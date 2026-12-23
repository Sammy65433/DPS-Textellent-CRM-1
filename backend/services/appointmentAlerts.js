import AppointmentAlert from "../models/AppointmentAlert.js";
import { sendSms } from "./twilioService.js";
import { fetchAllAppointments } from "./visitStats.js";
import { preparerPhone } from "./preparerDirectory.js";

const POLL_MS = 60 * 1000;
const CANCELLED = new Set(["cancelled", "canceled"]);
const NY_TZ = "America/New_York";
const COMPANY_LINE =
  "DPS Professional Tax Services · 1811 Springfield Ave, Maplewood, NJ 07040 · (973) 327-2340";

let timer = null;

function hasSmsProvider() {
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  );
}

function apptKey(appt) {
  const id = appt?.id ?? appt?._id;
  return `${appt?._source || "appt"}:${id}`;
}

function nyWallParts(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return {
    y: get("year"),
    mo: get("month"),
    d: get("day"),
    h: get("hour") % 24,
    mi: get("minute"),
    s: get("second"),
  };
}

// Converts an appointment's NY wall-clock date + "h:mm AM/PM" time into a UTC
// epoch ms. Two offset passes keep it correct across DST boundaries.
export function appointmentStartEpoch(dateStr, timeStr) {
  const date = String(dateStr || "");
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(timeStr || "").trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !match) return null;

  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;

  const [y, mo, d] = date.split("-").map(Number);
  const target = Date.UTC(y, mo - 1, d, hour, Number(match[2]));

  let utc = target;
  for (let i = 0; i < 2; i++) {
    const p = nyWallParts(new Date(utc));
    const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - utc;
    utc = target - offset;
  }
  return utc;
}

function clientName(appt) {
  return `${String(appt?.first_name || "").trim()} ${String(appt?.last_name || "").trim()}`.trim() || "A client";
}

function buildAlertBody(appt, kind) {
  const name = clientName(appt);
  const time = String(appt?.appointment_time || "").trim();
  const service = String(appt?.service || "appointment").trim();

  if (kind === "5m") {
    return `Starting soon: ${name}'s appointment is in about 5 minutes (${time} today, ${service}). Please head to the office. — ${COMPANY_LINE}`;
  }
  if (kind === "manual") {
    return `Alert: ${name} has an appointment at ${time} today (${service}). — ${COMPANY_LINE}`;
  }
  return `Reminder: ${name}'s appointment is at ${time} today (${service}). — ${COMPANY_LINE}`;
}

// Sends a reminder text to the appointment's preparer and records the attempt.
// kind: "30m" | "5m" | "manual". Manual sends are never deduped.
export async function sendPreparerAlert(appt, kind) {
  const key = apptKey(appt);
  const preparer = String(appt?.tax_preparer || appt?.preparer || "").trim();
  const phone = preparerPhone(preparer);
  const base = {
    appointmentKey: key,
    kind,
    appointmentId: String(appt?.id ?? appt?._id ?? ""),
    preparer,
    toPhone: phone || "",
  };

  if (!phone) {
    await AppointmentAlert.create({
      ...base,
      status: "skipped",
      error: "No phone number on file for this preparer.",
    });
    return { ok: false, reason: "No phone number on file for this preparer." };
  }

  try {
    await sendSms(phone, buildAlertBody(appt, kind));
    await AppointmentAlert.create({ ...base, status: "sent", sentAt: new Date() });
    return { ok: true, to: phone };
  } catch (error) {
    const message = error?.message || String(error);
    await AppointmentAlert.create({ ...base, status: "failed", error: message });
    return { ok: false, reason: message };
  }
}

async function alreadySent(key, kind) {
  // "sent" and "skipped" (e.g. preparer has no phone) are final; "failed"
  // alerts are retried on the next tick.
  return AppointmentAlert.exists({
    appointmentKey: key,
    kind,
    status: { $in: ["sent", "skipped"] },
  });
}

export async function runAppointmentAlertTick() {
  if (process.env.APPOINTMENT_ALERTS === "false") {
    return { sent: 0, reason: "disabled" };
  }
  if (!hasSmsProvider()) {
    return { sent: 0, reason: "no SMS provider" };
  }

  const appointments = await fetchAllAppointments();
  const now = Date.now();
  let sent = 0;

  for (const appt of appointments) {
    if (CANCELLED.has(String(appt?.status || "").toLowerCase())) continue;

    const start = appointmentStartEpoch(appt?.appointment_date, appt?.appointment_time);
    if (!start || start <= now) continue;

    const minutesUntil = (start - now) / 60000;
    const kinds = [];
    if (minutesUntil <= 30) kinds.push("30m");
    if (minutesUntil <= 5) kinds.push("5m");
    if (!kinds.length) continue;

    const key = apptKey(appt);
    for (const kind of kinds) {
      if (await alreadySent(key, kind)) continue;
      const result = await sendPreparerAlert(appt, kind);
      if (result.ok) {
        sent += 1;
        console.log(`Appointment ${kind} alert sent for ${key}`);
      } else {
        console.error(`Appointment ${kind} alert failed for ${key}:`, result.reason);
      }
    }
  }

  return { sent };
}

export function startAppointmentAlertScheduler() {
  if (timer) return;
  timer = setInterval(() => {
    runAppointmentAlertTick().catch((error) =>
      console.error("Appointment alert tick failed:", error?.message || error)
    );
  }, POLL_MS);
  runAppointmentAlertTick().catch(() => {});
}
