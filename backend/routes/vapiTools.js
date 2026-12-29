import express from "express";
import Contact from "../models/Contact.js";
import Message from "../models/Message.js";
import { dpsFetch } from "../services/dpsFetch.js";
import { sendTrackedSms } from "../services/trackedSms.js";
import {
  TAX_PREPARERS,
  durationForService,
  isValidService,
} from "../services/bookingCatalog.js";

const router = express.Router();
const DPS_SCOPE = "user123";
const DPS_API_URL = (process.env.DPS_API_URL || "").replace(/\/$/, "");
const BOOKING_URL = (
  process.env.DPS_BOOKING_URL || "https://www.dpstaxpro.com/booking"
).trim();
const LINK_TEXT_COOLDOWN_MS = 60 * 60 * 1000;

const MAX_NOTES = 5000;

function clip(value, max) {
  return String(value || "").trim().slice(0, max);
}

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

// Vapi custom tools send whatever header we configure. Accept either
// x-vapi-secret or a Bearer token so either dashboard setup works.
function requireVapiSecret(req, res, next) {
  const secret = process.env.VAPI_TOOL_SECRET;
  if (!secret) {
    return res
      .status(503)
      .json({ error: "VAPI_TOOL_SECRET is not configured on the server." });
  }
  const provided =
    req.headers["x-vapi-secret"] ||
    req.headers["vapi-tool-secret"] ||
    String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (provided !== secret) {
    return res.status(401).json({ error: "Unauthorized." });
  }
  next();
}

// "1:30 PM" / "1:30PM" / "13:30" / "09:00" -> minutes since midnight.
function timeToMinutes(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})\s*([AaPp]\.?[Mm]\.?)?$/);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = (match[3] || "").replace(/\./g, "").toUpperCase();

  if (minute > 59 || hour > 23) return null;

  if (meridiem === "AM" || meridiem === "PM") {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
  }
  // Bare "13:30" is treated as 24-hour; bare "9:00" stays literal and the
  // availability match will reject it if the caller meant 9 PM.

  return hour * 60 + minute;
}

// DPS stores times as "h:MM AM/PM" — normalize whatever the agent sends.
function normalizeTimeLabel(value) {
  const minutes = timeToMinutes(value);
  if (minutes === null) return null;
  const hour24 = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour24 % 12 || 12}:${String(minute).padStart(2, "0")} ${
    hour24 >= 12 ? "PM" : "AM"
  }`;
}

// Voice calls can't wait on a cold DPS backend: cap each preparer lookup
// and the whole merge so a tool call always answers inside Vapi's timeout.
const SLOT_TIMEOUT_MS = 9000;
const AVAILABILITY_CACHE_TTL_MS = 90 * 1000;
const availabilityCache = new Map(); // "date|duration" -> { at, slots }

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve([]), ms)),
  ]);
}

async function availabilityForPreparer(date, preparer, duration) {
  const params = new URLSearchParams({
    date,
    preparer,
    duration_minutes: String(duration),
  });
  const response = await dpsFetch(
    `${DPS_API_URL}/api/appointments/availability?${params}`,
    { timeoutMs: 8000 }
  );
  if (!response.ok) return [];
  const data = await response.json().catch(() => ({}));
  return Array.isArray(data.availableTimes) ? data.availableTimes : [];
}

// Returns [{ time, preparers: [...] }] sorted chronologically — every slot
// is open for at least one tax preparer. Cached briefly: callers often ask
// for the same date twice in one call, and it spares the DPS backend.
async function mergedAvailability(date, duration) {
  const cacheKey = `${date}|${duration}`;
  const cachedEntry = availabilityCache.get(cacheKey);
  if (cachedEntry && Date.now() - cachedEntry.at < AVAILABILITY_CACHE_TTL_MS) {
    return cachedEntry.slots;
  }

  const results = await Promise.all(
    TAX_PREPARERS.map(async (preparer) => ({
      preparer,
      times: await withTimeout(
        availabilityForPreparer(date, preparer, duration).catch(() => []),
        SLOT_TIMEOUT_MS
      ),
    }))
  );

  const byTime = new Map();
  for (const { preparer, times } of results) {
    for (const time of times) {
      if (!byTime.has(time)) byTime.set(time, []);
      byTime.get(time).push(preparer);
    }
  }

  const slots = [...byTime.entries()]
    .map(([time, preparers]) => ({
      time,
      preparers,
      minutes: timeToMinutes(time) ?? 0,
    }))
    .sort((a, b) => a.minutes - b.minutes)
    .map(({ time, preparers }) => ({ time, preparers }));

  // Don't cache an all-empty result — that usually means the DPS backend
  // was asleep, and the next caller deserves a fresh attempt.
  if (slots.length) {
    availabilityCache.set(cacheKey, { at: Date.now(), slots });
    if (availabilityCache.size > 200) {
      availabilityCache.delete(availabilityCache.keys().next().value);
    }
  }

  return slots;
}

async function findContactByPhone(fromDigits) {
  const candidates = [...new Set([fromDigits, fromDigits.slice(-10)])].filter(
    (p) => /^\d{7,15}$/.test(p)
  );
  if (!candidates.length) return null;
  return Contact.findOne({ userId: DPS_SCOPE, phone: { $in: candidates } }).lean();
}

async function logBookingNote({ phone, email, service, date, time, preparer }) {
  try {
    const digits = digitsOnly(phone);
    const note = `Booked via AI receptionist: ${service} on ${date} at ${time} with ${preparer}.`;
    const contact = digits ? await findContactByPhone(digits) : null;

    if (contact) {
      const merged = `${contact.notes || ""}\n${note}\n— ${new Date()
        .toISOString()
        .slice(0, 10)}`.slice(-MAX_NOTES);
      await Contact.updateOne({ _id: contact._id }, { $set: { notes: merged } });
    } else if (digits) {
      await Contact.create({
        userId: DPS_SCOPE,
        firstName: "Unknown",
        lastName: "",
        phone: digits,
        email: clip(email, 254).toLowerCase() || undefined,
        notes: note,
        tags: "phone-booking",
      });
    }
  } catch (error) {
    console.error("Booking note write failed:", error?.message || error);
  }
}

// POST /api/vapi-tools/availability
// Body: { date: "YYYY-MM-DD", service?: string, duration_minutes?: number }
router.post("/availability", requireVapiSecret, async (req, res) => {
  const { duration_minutes } = req.body ?? {};
  const date = clip(req.body?.date ?? req.body?.Date, 10);
  const service = clip(req.body?.service ?? req.body?.Service, 100);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) {
    return res.status(400).json({ error: "date must be YYYY-MM-DD." });
  }

  const duration =
    durationForService(service) ??
    ([15, 30, 60, 90, 120].includes(Number(duration_minutes))
      ? Number(duration_minutes)
      : 30);

  try {
    const slots = await mergedAvailability(date, duration);
    return res.json({
      date,
      duration_minutes: duration,
      service: isValidService(service) ? clip(service, 100) : "",
      slots,
      availableTimes: slots.map((s) => s.time),
    });
  } catch (error) {
    console.error("Vapi availability failed:", error?.message || error);
    return res.status(502).json({ error: "Could not check availability." });
  }
});

// POST /api/vapi-tools/book
// Body: { first_name, last_name, phone, email, service, date, time,
//         duration_minutes?, visit_format?, message? }
router.post("/book", requireVapiSecret, async (req, res) => {
  const body = req.body ?? {};
  const pick = (...keys) => {
    for (const key of keys) {
      if (body[key] !== undefined && body[key] !== null && body[key] !== "") {
        return body[key];
      }
    }
    return "";
  };
  const firstName = clip(pick("first_name", "firstName", "First_name"), 100);
  const lastName = clip(pick("last_name", "lastName", "Last_name"), 100);
  const phone = digitsOnly(pick("phone", "Phone", "callbackNumber"));
  const email = clip(pick("email", "emailAddress", "Email"), 254).toLowerCase();
  const service = clip(pick("service", "Service"), 100);
  const date = clip(pick("date", "appointment_date", "Date"), 10);
  const rawTime = pick("time", "Time", "appointment_time");
  const message = clip(pick("message", "notes", "Message"), 1000);
  const visitFormat = clip(pick("visit_format", "visitFormat"), 20);

  if (!firstName || !lastName || !phone || !email || !service || !date || !rawTime) {
    return res.status(400).json({
      error:
        "Missing required fields: first_name, last_name, phone, email, service, date, time.",
    });
  }
  if (!isValidService(service)) {
    return res.status(400).json({
      error: `Unknown service "${service}". Choose one of the listed DPS services.`,
    });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: "date must be YYYY-MM-DD." });
  }

  const time = normalizeTimeLabel(rawTime);
  if (!time) {
    return res.status(400).json({ error: "time must look like '2:30 PM'." });
  }

  const duration = durationForService(service);

  try {
    // Resolve which preparer is actually free at the requested slot.
    const slots = await mergedAvailability(date, duration);
    const slot = slots.find((s) => s.time === time);
    if (!slot) {
      return res.status(409).json({
        error: `That time is no longer available on ${date}. Offer the caller another slot from check-availability.`,
      });
    }
    const preparer = slot.preparers[0];

    const payload = {
      first_name: firstName,
      last_name: lastName,
      phone,
      email,
      service,
      tax_preparer: preparer,
      appointment_date: date,
      appointment_time: time,
      duration_minutes: duration,
      visit_format: visitFormat || null,
      message: message || "Booked by AI phone receptionist.",
    };

    const response = await dpsFetch(`${DPS_API_URL}/api/appointments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 409) {
      return res.status(409).json({
        error: data.message || "That time was just taken — offer another slot.",
      });
    }
    if (!response.ok) {
      console.error("DPS booking failed:", response.status, data);
      return res.status(502).json({ error: "Booking failed upstream." });
    }

    await logBookingNote({
      phone,
      email,
      service,
      date,
      time,
      preparer,
    });

    return res.status(201).json({
      ok: true,
      booked: true,
      appointment: {
        service,
        date,
        time,
        duration_minutes: duration,
        preparer,
        visit_format: visitFormat || null,
      },
      confirmationEmailSent: Boolean(data.confirmationEmailSent),
    });
  } catch (error) {
    console.error("Vapi booking failed:", error?.message || error);
    return res.status(502).json({ error: "Could not complete the booking." });
  }
});

// POST /api/vapi-tools/send-link
// Body: { phone } — texts the caller the self-serve booking link through
// the CRM's Twilio line so it lands in Messages like any other outbound text.
router.post("/send-link", requireVapiSecret, async (req, res) => {
  const body = req.body ?? {};
  const rawPhone =
    body.phone ??
    body.callbackNumber ??
    body.callback_number ??
    body.customerNumber ??
    "";
  const phone = digitsOnly(rawPhone);

  if (!/^\d{10,15}$/.test(phone)) {
    return res.status(400).json({
      error: "phone must be a valid callback number (10-15 digits).",
    });
  }

  try {
    // Alex may call this twice in one call — don't spam the caller.
    const recent = await Message.findOne({
      userId: DPS_SCOPE,
      toPhone: { $in: [phone, phone.slice(-10)] },
      source: "ai-receptionist",
      createdAt: { $gte: new Date(Date.now() - LINK_TEXT_COOLDOWN_MS) },
    }).lean();

    if (recent) {
      return res.json({ ok: true, sent: false, reason: "already_sent" });
    }

    const result = await sendTrackedSms({
      toPhone: phone,
      body: `DPS Tax Services: book your appointment online here: ${BOOKING_URL}`,
      source: "ai-receptionist",
    });

    if (!result?.ok) {
      return res.status(502).json({ error: "Could not send the text." });
    }

    return res.json({ ok: true, sent: true });
  } catch (error) {
    console.error("Vapi send-link failed:", error?.message || error);
    return res.status(502).json({ error: "Could not send the text." });
  }
});

export default router;
