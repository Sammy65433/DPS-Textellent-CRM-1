import AutoResponder from "../models/AutoResponder.js";
import Message from "../models/Message.js";
import { sendSms, withTextOnlyNotice } from "./twilioService.js";

const DPS_SCOPE = "user123";
const TZ = "America/New_York";

// Carrier-level keywords (opt-out/opt-in/help) must never get an
// auto-responder reply — Twilio handles these itself.
const SKIP_KEYWORDS = new Set([
  "stop", "stopall", "unsubscribe", "cancel", "end", "quit",
  "start", "unstop", "yes", "no", "help", "info",
]);

const DEFAULT_MESSAGES = {
  out_of_office:
    "Thanks for reaching out to DPS Professional Tax Services. We are currently out of the office and will get back to you as soon as possible.",
  after_hours:
    "Thanks for reaching out to DPS Professional Tax Services. We are currently closed and will respond during business hours.",
};

function etNow() {
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
  }).format(now); // YYYY-MM-DD
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const [hour, minute] = `${get("hour")}:${get("minute")}`.split(":").map(Number);
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    dateKey,
    minutes: (hour % 24) * 60 + minute,
    weekday: weekdayMap[get("weekday")] ?? new Date(now).getDay(),
  };
}

function parseHM(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ""));
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

function isoDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function isOutOfOfficeActive(config, dateKey) {
  if (!config?.active) return false;
  const start = isoDate(config.startDate);
  const end = isoDate(config.endDate);
  // Missing bounds are treated as unbounded.
  if (start && dateKey < start) return false;
  if (end && dateKey > end) return false;
  return true;
}

function isAfterHoursActive(config, now) {
  if (!config?.active) return false;
  const start = parseHM(config.startTime);
  const end = parseHM(config.endTime);
  if (start === null || end === null || start === end) return false;
  const weekdays = Array.isArray(config.weekdays) ? config.weekdays : [];
  if (weekdays.length && !weekdays.includes(now.weekday)) return false;
  // Overnight windows (e.g. 17:00 -> 09:00) wrap past midnight.
  const inWindow =
    start < end
      ? now.minutes >= start && now.minutes < end
      : now.minutes >= start || now.minutes < end;
  return inWindow;
}

function personalize(text, contact) {
  const firstName = contact?.firstName || "";
  const lastName = contact?.lastName || "";
  const fullName = `${firstName} ${lastName}`.trim() || "there";
  return String(text)
    .replace(/{{firstName}}/g, firstName)
    .replace(/{{lastName}}/g, lastName)
    .replace(/{{fullName}}/g, fullName)
    .replace(/{{companyName}}/g, "DPS Professional Tax Services")
    .replace(/{{companyPhone}}/g, "(973) 327-2340");
}

// Returns the applicable responder config, or null. Out-of-office wins over
// after-hours when both windows overlap.
async function pickResponder(now) {
  const [ooo, afterHours] = await Promise.all([
    AutoResponder.findOne({ userId: DPS_SCOPE, type: "out_of_office" }),
    AutoResponder.findOne({ userId: DPS_SCOPE, type: "after_hours" }),
  ]);

  if (isOutOfOfficeActive(ooo, now.dateKey)) return { config: ooo, type: "out_of_office" };
  if (isAfterHoursActive(afterHours, now)) return { config: afterHours, type: "after_hours" };
  return null;
}

// Sends an SMS auto-reply for an inbound text and logs it as an outbound
// Message so it shows up in the contact's conversation. Never throws.
export async function maybeSendSmsAutoReply({ contact, from, to, body }) {
  try {
    const keyword = String(body || "").trim().toLowerCase();
    if (SKIP_KEYWORDS.has(keyword)) return { sent: false, reason: "keyword" };

    const now = etNow();
    const picked = await pickResponder(now);
    if (!picked) return { sent: false, reason: "no responder active" };

    const { config, type } = picked;
    // Inbound SMS can only trigger the SMS channel.
    if (config.channels === "email") return { sent: false, reason: "sms channel disabled" };

    const raw =
      (config.smsMessage || "").trim() ||
      (config.message || "").trim() ||
      DEFAULT_MESSAGES[type];
    const replyBody = withTextOnlyNotice(personalize(raw, contact));
    if (!replyBody) return { sent: false, reason: "empty message" };

    const twilioMessage = await sendSms(from, replyBody);

    await Message.create({
      userId: DPS_SCOPE,
      contactId: contact?._id ?? null,
      toPhone: from,
      fromPhone: process.env.TWILIO_PHONE_NUMBER || to,
      body: replyBody,
      direction: "outbound",
      status: twilioMessage.status || "sent",
      twilioSid: twilioMessage.sid,
    });

    console.log("Auto-reply sent:", type, "to", from);
    return { sent: true, type };
  } catch (error) {
    console.error("Auto-reply failed:", error?.message || error);
    return { sent: false, reason: "error" };
  }
}
