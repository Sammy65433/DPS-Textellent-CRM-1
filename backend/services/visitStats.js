import Contact from "../models/Contact.js";
import { dpsFetch } from "./dpsFetch.js";

const DPS_SCOPE = "user123";
const CANCELLED = new Set(["cancelled", "canceled"]);

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

// Contacts store digits only; appointments may include formatting. Compare on
// the last 10 digits so US numbers match regardless of country-code storage.
function phoneKey(value) {
  const digits = digitsOnly(value);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function emailKey(value) {
  return String(value || "").trim().toLowerCase();
}

async function fetchAppointmentList(path) {
  const base = process.env.DPS_API_URL?.replace(/\/$/, "");
  const key = process.env.DPS_STAFF_API_KEY;
  if (!base || !key) return [];

  try {
    const response = await dpsFetch(`${base}${path}`, {
      headers: { "X-DPS-Staff-Key": key },
      timeoutMs: 30000,
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : Array.isArray(data?.appointments) ? data.appointments : [];
  } catch (error) {
    console.error(`Visit stats fetch failed for ${path}:`, error?.message || error);
    return [];
  }
}

export async function fetchAllAppointments() {
  const [tax, realty] = await Promise.all([
    fetchAppointmentList("/api/appointments"),
    fetchAppointmentList("/api/realty-appointments"),
  ]);
  return [
    ...tax.map((a) => ({ ...a, _source: "tax" })),
    ...realty.map((a) => ({ ...a, _source: "realty" })),
  ];
}

// Returns Map<contactId, { visitCount, lastVisit }> for every contact.
// visitCount is the number of matched non-cancelled appointments.
export function computeVisitStats(contacts, appointments) {
  const byPhone = new Map();
  const byEmail = new Map();

  appointments.forEach((appt, index) => {
    if (CANCELLED.has(String(appt?.status || "").toLowerCase())) return;
    const date = appt?.appointment_date ? String(appt.appointment_date) : null;
    if (!date) return;

    const entry = { id: appt?.id ?? appt?._id ?? `appt-${index}`, date };
    const pKey = phoneKey(appt.phone);
    const eKey = emailKey(appt.email);
    if (pKey) {
      if (!byPhone.has(pKey)) byPhone.set(pKey, []);
      byPhone.get(pKey).push(entry);
    }
    if (eKey) {
      if (!byEmail.has(eKey)) byEmail.set(eKey, []);
      byEmail.get(eKey).push(entry);
    }
  });

  const stats = new Map();
  for (const contact of contacts) {
    const matched = new Map();
    const pKey = phoneKey(contact.phone);
    const eKey = emailKey(contact.email);
    if (pKey && byPhone.has(pKey)) {
      for (const entry of byPhone.get(pKey)) matched.set(String(entry.id), entry.date);
    }
    if (eKey && byEmail.has(eKey)) {
      for (const entry of byEmail.get(eKey)) matched.set(String(entry.id), entry.date);
    }

    const dates = [...matched.values()].sort();
    stats.set(String(contact._id), {
      visitCount: matched.size,
      lastVisit: dates.length ? dates[dates.length - 1] : null,
    });
  }
  return stats;
}

// Returns [{ contact, visitCount, lastVisit }] for contacts whose last
// appointment is older than `days`. Contacts with no appointment history use
// their account creation date as the clock.
export async function findInactiveContacts(days) {
  const threshold = Number.isFinite(days) && days > 0 ? days : 365;
  const cutoff = Date.now() - threshold * 86400000;

  const contacts = await Contact.find({
    userId: DPS_SCOPE,
    $or: [{ email: { $regex: /.+/ } }, { phone: { $regex: /.+/ } }],
  });

  const appointments = await fetchAllAppointments();
  const stats = computeVisitStats(contacts, appointments);

  const inactive = [];
  for (const contact of contacts) {
    const stat = stats.get(String(contact._id)) || { visitCount: 0, lastVisit: null };
    let isInactive;
    if (!stat.lastVisit) {
      const created = contact.createdAt ? new Date(contact.createdAt).getTime() : 0;
      isInactive = created > 0 && created < cutoff;
    } else {
      const last = new Date(`${stat.lastVisit}T00:00:00Z`).getTime();
      isInactive = Number.isFinite(last) && last < cutoff;
    }
    if (isInactive) inactive.push({ contact, visitCount: stat.visitCount, lastVisit: stat.lastVisit });
  }
  return inactive;
}
