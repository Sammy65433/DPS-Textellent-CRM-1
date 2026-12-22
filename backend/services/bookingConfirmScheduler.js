import BookingConfirmation from "../models/BookingConfirmation.js";
import Contact from "../models/Contact.js";
import EmailMessage from "../models/EmailMessage.js";
import { Resend } from "resend";
import { withTextOnlyNotice } from "./twilioService.js";
import { sendTrackedSms } from "./trackedSms.js";
import { isSmsSuppressed } from "./smsSuppression.js";
import { fetchAllAppointments } from "./visitStats.js";
import { logAudit } from "./auditLog.js";

const DPS_SCOPE = "user123";
const POLL_MS = 60 * 1000;
// Only confirm appointments created recently — prevents a mass send of
// historical bookings the first time this runs after deploy.
const RECENT_WINDOW_MS = 3 * 60 * 60 * 1000;
const CANCELLED = new Set(["cancelled", "canceled"]);
const COMPANY_PHONE = "(973) 327-2340";
const COMPANY_ADDRESS = "1811 Springfield Ave, Maplewood, NJ 07040";
const BOOKING_URL = "https://www.dpstaxpro.com/booking";

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function phoneKey(value) {
  const digits = digitsOnly(value);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function hasEmailProvider() {
  return !!process.env.RESEND_API_KEY;
}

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

function formatVisitDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatVisitFormat(value) {
  const v = String(value || "").toLowerCase();
  if (v === "in_person" || v === "in-person" || v === "office") return "in person";
  if (v === "phone" || v === "virtual" || v === "video") return v === "phone" ? "by phone" : v;
  return value || "";
}

async function findMatchingContact(appt) {
  const pKey = phoneKey(appt.phone);
  const eKey = String(appt.email || "").trim().toLowerCase();
  const or = [];
  if (pKey.length >= 7) or.push({ phone: { $regex: `${pKey}$` } });
  if (eKey) or.push({ email: eKey });
  if (!or.length) return null;
  try {
    return await Contact.findOne({ userId: DPS_SCOPE, $or: or });
  } catch {
    return null;
  }
}

function buildSms({ firstName, service, dateStr, time, visitFormat }) {
  const when = [formatVisitDate(dateStr), time].filter(Boolean).join(" at ");
  const parts = [
    `Hi ${firstName}, your appointment is confirmed!`,
    `${service || "Appointment"} — ${when}${visitFormat ? ` (${visitFormat})` : ""}.`,
    `${COMPANY_ADDRESS}. Questions? Call ${COMPANY_PHONE}.`,
  ];
  return parts.join(" ");
}

function buildEmail({ firstName, service, dateStr, time, visitFormat, preparer }) {
  const when = [formatVisitDate(dateStr), time].filter(Boolean).join(" at ");
  const subject = `Appointment Confirmed — DPS Professional Tax Services`;
  const rows = [
    ["Service", service || "Appointment"],
    ["Date", dateStr || ""],
    ["Time", time || ""],
    ...(visitFormat ? [["Visit format", visitFormat]] : []),
    ...(preparer ? [["With", preparer]] : []),
    ["Location", COMPANY_ADDRESS],
  ].filter(([, v]) => v);

  const text = [
    `Hi ${firstName},`,
    ``,
    `Thank you for booking with DPS Professional Tax Services. Here are your appointment details:`,
    ``,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ``,
    `Need to reschedule or have questions? Call us at ${COMPANY_PHONE} or visit ${BOOKING_URL}`,
    ``,
    `We look forward to seeing you!`,
    ``,
    `DPS Professional Tax Services`,
    COMPANY_ADDRESS,
    COMPANY_PHONE,
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
      <h2 style="color:#0f5c54;margin-bottom:4px">Appointment Confirmed</h2>
      <p>Hi ${firstName},</p>
      <p>Thank you for booking with <strong>DPS Professional Tax Services</strong>. Here are your appointment details:</p>
      <table style="border-collapse:collapse;width:100%;margin:16px 0">
        ${rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:13px">${k}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`).join("")}
      </table>
      <p>Need to reschedule or have questions? Call us at <a href="tel:${COMPANY_PHONE.replace(/\D/g, "")}">${COMPANY_PHONE}</a> or visit <a href="${BOOKING_URL}">${BOOKING_URL}</a>.</p>
      <p>We look forward to seeing you!</p>
      <p style="color:#6b7280;font-size:13px;margin-top:24px">DPS Professional Tax Services<br>${COMPANY_ADDRESS}<br>${COMPANY_PHONE}</p>
    </div>`;

  return { subject, text, html };
}

async function sendConfirmation(appt) {
  const key = apptKey(appt);
  const contact = await findMatchingContact(appt);
  const smsSuppressed = appt.phone ? await isSmsSuppressed(appt.phone) : false;
  const canSms =
    hasSmsProvider() &&
    !!appt.phone &&
    !CANCELLED.has(String(appt.status || "").toLowerCase()) &&
    !smsSuppressed &&
    !contact?.smsOptedOutAt;
  const canEmail = hasEmailProvider() && !!appt.email && !contact?.emailOptedOutAt;
  if (!canSms && !canEmail) {
    await BookingConfirmation.create({ userId: DPS_SCOPE, appointmentId: key });
    return { key, sent: false, reason: "no reachable channel" };
  }

  const firstName =
    contact?.firstName || String(appt.first_name || "").trim() || "there";
  const service = String(appt.service || "").trim();
  const dateStr = String(appt.appointment_date || "");
  const time = String(appt.appointment_time || "").trim();
  const visitFormat = formatVisitFormat(appt.visit_format);
  const preparer = String(appt.tax_preparer || appt.preparer || "").trim();

  const record = { userId: DPS_SCOPE, appointmentId: key };
  let delivered = false;

  if (canSms) {
    const body = withTextOnlyNotice(buildSms({ firstName, service, dateStr, time, visitFormat }));
    try {
      const result = await sendTrackedSms({
        toPhone: appt.phone,
        body,
        contactId: contact?._id ?? null,
        source: "booking_confirmation",
        retryable: false,
      });
      if (result.ok) {
        record.smsSent = true;
        delivered = true;
        console.log("Booking confirmation SMS sent for", key);
      }
    } catch (error) {
      console.error("Booking confirmation SMS failed for", key, error?.message || error);
    }
  }

  if (canEmail) {
    const { subject, text, html } = buildEmail({ firstName, service, dateStr, time, visitFormat, preparer });
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const result = await resend.emails.send({
        from: "DPS CRM <appointments@dpstaxpro.com>",
        to: appt.email,
        subject,
        text,
        html,
      });
      if (result.error) throw new Error(result.error.message || "send failed");
      record.emailSent = true;
      delivered = true;
      if (contact) {
        await EmailMessage.create({
          userId: DPS_SCOPE,
          contactId: contact._id,
          toEmail: String(appt.email).trim().toLowerCase(),
          subject,
          body: text,
          status: "sent",
          resendId: result.data?.id || null,
        });
      }
      console.log("Booking confirmation email sent for", key);
    } catch (error) {
      console.error("Booking confirmation email failed for", key, error?.message || error);
    }
  }

  await BookingConfirmation.create(record);
  return { key, sent: delivered };
}

export async function runBookingConfirmationTick() {
  if (process.env.BOOKING_CONFIRMATIONS === "false") {
    return { sent: 0, reason: "disabled" };
  }

  const appointments = await fetchAllAppointments();
  const cutoff = Date.now() - RECENT_WINDOW_MS;
  const candidates = appointments.filter((appt) => {
    if (CANCELLED.has(String(appt?.status || "").toLowerCase())) return false;
    const created = appt?.created_at ? new Date(appt.created_at).getTime() : 0;
    return Number.isFinite(created) && created > cutoff && created <= Date.now() + 60000;
  });
  if (!candidates.length) return { sent: 0 };

  const keys = candidates.map(apptKey);
  const existing = await BookingConfirmation.find({
    userId: DPS_SCOPE,
    appointmentId: { $in: keys },
  }).lean();
  const done = new Set(existing.map((e) => e.appointmentId));

  let sent = 0;
  for (const appt of candidates) {
    const key = apptKey(appt);
    if (done.has(key)) continue;
    const result = await sendConfirmation(appt);
    if (result.sent) sent += 1;
  }

  if (sent > 0) {
    logAudit({
      staffEmail: "scheduler",
      action: "booking.confirmation.tick",
      targetType: "appointments",
      details: `${sent} booking confirmation(s) sent`,
    });
  }
  return { sent, candidates: candidates.length };
}

export const startBookingConfirmScheduler = () => {
  const tick = async () => {
    try {
      await runBookingConfirmationTick();
    } catch (error) {
      console.error("Booking confirmation scheduler error:", error?.message || error);
    }
  };

  tick();
  setInterval(tick, POLL_MS);
  console.log("Booking confirmation scheduler started.");
};
