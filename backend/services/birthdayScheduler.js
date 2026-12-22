import Contact from "../models/Contact.js";
import AutoResponder from "../models/AutoResponder.js";
import { Resend } from "resend";
import { withTextOnlyNotice } from "./twilioService.js";
import { sendTrackedSms } from "./trackedSms.js";
import { logAudit } from "./auditLog.js";
import { renderPlaceholders } from "./placeholders.js";
import { getSuppressedPhoneSet } from "./smsSuppression.js";
import {
  emailMarketingEligible,
  smsMarketingEligible,
} from "./marketingCompliance.js";
import { marketingEmailFooter } from "./emailCompliance.js";

const DPS_SCOPE = "user123";
const SEND_GAP_MS = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_BIRTHDAY_BODY = (name) =>
  `Happy Birthday, ${name}!\n\nWishing you a wonderful day and a great year ahead. Thank you for being part of the DPS Professional Tax Services family.\n\nIf there's anything we can help you with this year — taxes, notary, real estate, or anything else — just reply to this email or call (973) 327-2340.\n\nWarmly,\nDPS Professional Tax Services\n1811 Springfield Ave, Maplewood, NJ 07040`;

const DEFAULT_BIRTHDAY_SMS = (name) =>
  `Happy Birthday, ${name}! 🎉 Wishing you a wonderful year ahead from all of us at DPS Professional Tax Services. Questions? Call (973) 327-2340.`;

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

async function getBirthdayConfig() {
  try {
    return await AutoResponder.findOne({ userId: DPS_SCOPE, type: "birthday" });
  } catch {
    return null;
  }
}

function birthdaySendHour(config) {
  if (config?.active && config.sendTime) {
    const hour = Number(String(config.sendTime).split(":")[0]);
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
  }
  return 9;
}

export function personalizeBirthday(text, contact) {
  return renderPlaceholders(text, contact);
}

export async function runBirthdayTick() {
  const canEmail = hasEmailProvider();
  const canSms = hasSmsProvider();
  if (!canEmail && !canSms) {
    return { sent: 0, reason: "no providers configured" };
  }

  const resend = canEmail ? new Resend(process.env.RESEND_API_KEY) : null;
  const config = await getBirthdayConfig();
  const isActive = !!config?.active;

  // Legacy behavior: an inactive/missing config still sends the default
  // email. When active, the saved channels/messages/send-time take over.
  const channels =
    isActive && ["sms", "email", "both"].includes(config.channels)
      ? config.channels
      : "email";
  const customEmail = isActive
    ? (config.emailMessage || config.message || "").trim()
    : "";
  const customSms = isActive
    ? (config.smsMessage || config.message || "").trim()
    : "";

  const now = new Date();
  const etDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now); // YYYY-MM-DD
  const [year, month, day] = etDate.split("-").map(Number);

  const contacts = await Contact.find({
    userId: DPS_SCOPE,
    birthday: { $ne: null },
    $or: [{ email: { $regex: /.+/ } }, { phone: { $regex: /.+/ } }],
  });
  const suppressedPhones = await getSuppressedPhoneSet(
    contacts.map((contact) => contact.phone).filter(Boolean)
  );

  let sent = 0;
  for (const contact of contacts) {
    const b = contact.birthday;
    if (!b) continue;
    if (b.getUTCMonth() + 1 !== month || b.getUTCDate() !== day) continue;
    if (contact.lastBirthdaySentDate === etDate) continue;

    const name = contact.firstName || contact.name || "friend";
    const wantsEmail =
      canEmail &&
      (channels === "email" || channels === "both") &&
      emailMarketingEligible(contact);
    const wantsSms =
      canSms &&
      (channels === "sms" || channels === "both") &&
      smsMarketingEligible(contact, suppressedPhones);
    if (!wantsEmail && !wantsSms) continue;

    let delivered = false;

    if (wantsEmail) {
      const body = customEmail
        ? personalizeBirthday(customEmail, contact)
        : DEFAULT_BIRTHDAY_BODY(name);

      const footer = marketingEmailFooter(contact);
      try {
        await resend.emails.send({
          from: "DPS CRM <appointments@dpstaxpro.com>",
          to: contact.email,
          subject: `Happy Birthday, ${name}! 🎂`,
          text: `${body}${footer.text}`,
          ...(Object.keys(footer.headers).length ? { headers: footer.headers } : {}),
        });
        delivered = true;
        console.log("Birthday email sent to", contact.email);
      } catch (emailError) {
        console.error("Birthday email failed for", contact.email, emailError);
      }
    }

    if (wantsSms) {
      const body = withTextOnlyNotice(
        customSms
          ? personalizeBirthday(customSms, contact)
          : DEFAULT_BIRTHDAY_SMS(name)
      );

      try {
        const result = await sendTrackedSms({
          toPhone: contact.phone,
          body,
          contactId: contact._id,
          source: "birthday",
          retryable: true,
        });
        if (result.ok) {
          delivered = true;
          console.log("Birthday SMS sent to", contact.phone);
        }
      } catch (smsError) {
        console.error("Birthday SMS failed for", contact.phone, smsError?.message || smsError);
      }
    }

    if (delivered) {
      contact.lastBirthdaySentDate = etDate;
      await contact.save();
      sent += 1;
      await sleep(SEND_GAP_MS);
    }
  }

  if (sent > 0) {
    logAudit({
      staffEmail: "scheduler",
      action: "birthday.tick",
      targetType: "contacts",
      details: `${sent} birthday greeting(s) sent on ${etDate}`,
    });
  }

  return { sent, date: etDate };
}

export const startBirthdayScheduler = () => {
  if (!hasEmailProvider() && !hasSmsProvider()) {
    console.log("Birthday scheduler disabled: no email or SMS provider configured.");
    return;
  }

  const tick = async () => {
    try {
      const now = new Date();
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        hour: "2-digit",
        hour12: false,
      }).formatToParts(now);
      const etHour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
      const config = await getBirthdayConfig();
      // Only send once per day, at the configured hour (default 9 AM ET).
      if (etHour !== birthdaySendHour(config)) return;
      await runBirthdayTick();
    } catch (error) {
      console.error("Birthday scheduler error:", error.message);
    }
  };

  // Run once on startup (in case the server started during the send hour)
  // and then hourly.
  tick();
  setInterval(tick, 60 * 60 * 1000);
  console.log("Birthday scheduler started.");
};
