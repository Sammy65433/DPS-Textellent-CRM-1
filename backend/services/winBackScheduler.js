import AutoResponder from "../models/AutoResponder.js";
import Contact from "../models/Contact.js";
import EmailMessage from "../models/EmailMessage.js";
import Message from "../models/Message.js";
import { Resend } from "resend";
import { sendSms } from "./twilioService.js";
import { findInactiveContacts } from "./visitStats.js";
import { logAudit } from "./auditLog.js";

const DPS_SCOPE = "user123";
const SEND_GAP_MS = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_WIN_BACK_EMAIL = (name) =>
  `Hi ${name},\n\nIt's been a while since your last visit to DPS Professional Tax Services, and we'd love to help you again — whether it's tax preparation, notary services, or real estate closing needs.\n\nBook an appointment anytime at https://www.dpstaxpro.com/booking or call us at (973) 327-2340.\n\nWe look forward to seeing you.\n\nWarmly,\nDPS Professional Tax Services\n1811 Springfield Ave, Maplewood, NJ 07040`;

const DEFAULT_WIN_BACK_SMS = (name) =>
  `Hi ${name}, it's been a while since your last visit to DPS Professional Tax Services. We'd love to help — book at https://www.dpstaxpro.com/booking or call (973) 327-2340.`;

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

async function getWinBackConfig() {
  try {
    return await AutoResponder.findOne({ userId: DPS_SCOPE, type: "win_back" });
  } catch {
    return null;
  }
}

function winBackSendHour(config) {
  if (config?.active && config.sendTime) {
    const hour = Number(String(config.sendTime).split(":")[0]);
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
  }
  return 9;
}

function personalize(text, contact) {
  const firstName = contact.firstName || "";
  const lastName = contact.lastName || "";
  const fullName = `${firstName} ${lastName}`.trim() || "there";
  return String(text)
    .replace(/{{firstName}}/g, firstName)
    .replace(/{{lastName}}/g, lastName)
    .replace(/{{fullName}}/g, fullName)
    .replace(/{{companyName}}/g, "DPS Professional Tax Services")
    .replace(/{{companyPhone}}/g, "(973) 327-2340")
    .replace(/{{companyWebsite}}/g, "https://www.dpstaxpro.com")
    .replace(/{{companyEmail}}/g, "info@DPStaxpro.com")
    .replace(/{{companyAddress}}/g, "1811 Springfield Ave, Maplewood, NJ");
}

export async function runWinBackTick() {
  const config = await getWinBackConfig();
  if (!config?.active) return { sent: 0, reason: "disabled" };

  const canEmail = hasEmailProvider();
  const canSms = hasSmsProvider();
  if (!canEmail && !canSms) return { sent: 0, reason: "no providers configured" };

  const channels = ["sms", "email", "both"].includes(config.channels)
    ? config.channels
    : "both";
  const inactiveDays =
    Number.isFinite(config.inactiveDays) && config.inactiveDays > 0
      ? config.inactiveDays
      : 365;

  const customEmail = (config.emailMessage || config.message || "").trim();
  const customSms = (config.smsMessage || config.message || "").trim();

  const now = new Date();
  const etDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now);

  const inactive = await findInactiveContacts(inactiveDays);
  const resend = canEmail ? new Resend(process.env.RESEND_API_KEY) : null;

  let sent = 0;
  for (const contact of inactive) {
    if (contact.lastWinBackSentDate === etDate) continue;

    const name = contact.firstName || "there";
    const wantsEmail =
      canEmail && (channels === "email" || channels === "both") && !!contact.email;
    const wantsSms =
      canSms && (channels === "sms" || channels === "both") && !!contact.phone;
    if (!wantsEmail && !wantsSms) continue;

    let delivered = false;

    if (wantsEmail) {
      const body = customEmail
        ? personalize(customEmail, contact)
        : DEFAULT_WIN_BACK_EMAIL(name);
      const subject = `We miss you at DPS Professional Tax Services`;

      try {
        const result = await resend.emails.send({
          from: "DPS CRM <appointments@dpstaxpro.com>",
          to: contact.email,
          subject,
          text: body,
        });
        if (result.error) throw new Error(result.error.message || "send failed");
        await EmailMessage.create({
          userId: DPS_SCOPE,
          contactId: contact._id,
          toEmail: String(contact.email).trim().toLowerCase(),
          subject,
          body,
          status: "sent",
          resendId: result.data?.id || null,
        });
        delivered = true;
        console.log("Win-back email sent to", contact.email);
      } catch (emailError) {
        console.error("Win-back email failed for", contact.email, emailError?.message || emailError);
      }
    }

    if (wantsSms) {
      const body = customSms
        ? personalize(customSms, contact)
        : DEFAULT_WIN_BACK_SMS(name);

      try {
        const twilioMessage = await sendSms(contact.phone, body);
        await Message.create({
          userId: DPS_SCOPE,
          contactId: contact._id,
          toPhone: contact.phone,
          fromPhone: process.env.TWILIO_PHONE_NUMBER || "",
          body,
          direction: "outbound",
          status: twilioMessage.status || "sent",
          twilioSid: twilioMessage.sid,
        });
        delivered = true;
        console.log("Win-back SMS sent to", contact.phone);
      } catch (smsError) {
        console.error("Win-back SMS failed for", contact.phone, smsError?.message || smsError);
      }
    }

    if (delivered) {
      contact.lastWinBackSentDate = etDate;
      await contact.save();
      sent += 1;
      await sleep(SEND_GAP_MS);
    }
  }

  if (sent > 0) {
    logAudit({
      staffEmail: "scheduler",
      action: "winback.tick",
      targetType: "contacts",
      details: `${sent} win-back message(s) sent on ${etDate} (inactive > ${inactiveDays} days)`,
    });
  }

  return { sent, date: etDate, inactive: inactive.length };
}

export const startWinBackScheduler = () => {
  const tick = async () => {
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "2-digit",
        hour12: false,
      }).formatToParts(now);
      const etHour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
      const config = await getWinBackConfig();
      if (!config?.active) return;
      if (etHour !== winBackSendHour(config)) return;
      await runWinBackTick();
    } catch (error) {
      console.error("Win-back scheduler error:", error.message);
    }
  };

  tick();
  setInterval(tick, 60 * 60 * 1000);
  console.log("Win-back scheduler started.");
};
