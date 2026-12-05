import Contact from "../models/Contact.js";
import AutoResponder from "../models/AutoResponder.js";
import { Resend } from "resend";
import { logAudit } from "./auditLog.js";

const DPS_SCOPE = "user123";
const SEND_GAP_MS = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_BIRTHDAY_BODY = (name) =>
  `Happy Birthday, ${name}!\n\nWishing you a wonderful day and a great year ahead. Thank you for being part of the DPS Professional Tax Services family.\n\nIf there's anything we can help you with this year — taxes, notary, real estate, or anything else — just reply to this email or call (973) 327-2340.\n\nWarmly,\nDPS Professional Tax Services\n1811 Springfield Ave, Maplewood, NJ 07040`;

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

function personalizeBirthday(text, contact) {
  const firstName = contact.firstName || "";
  const lastName = contact.lastName || "";
  const fullName = `${firstName} ${lastName}`.trim() || contact.name || "friend";
  return String(text)
    .replace(/{{firstName}}/g, firstName)
    .replace(/{{lastName}}/g, lastName)
    .replace(/{{fullName}}/g, fullName)
    .replace(/{{companyName}}/g, "DPS Professional Tax Services")
    .replace(/{{companyPhone}}/g, "(973) 327-2340");
}

export async function runBirthdayTick() {
  if (!process.env.RESEND_API_KEY) return { sent: 0, reason: "no api key" };

  const resend = new Resend(process.env.RESEND_API_KEY);
  const config = await getBirthdayConfig();
  const customBody = config?.active
    ? (config.emailMessage || config.message || "").trim()
    : "";
  const now = new Date();
  const etDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now); // YYYY-MM-DD
  const [year, month, day] = etDate.split("-").map(Number);

  const contacts = await Contact.find({
    userId: DPS_SCOPE,
    birthday: { $ne: null },
    email: { $ne: "" },
  });

  let sent = 0;
  for (const contact of contacts) {
    const b = contact.birthday;
    if (!b) continue;
    if (b.getUTCMonth() + 1 !== month || b.getUTCDate() !== day) continue;
    if (contact.lastBirthdaySentDate === etDate) continue;

    const name = contact.firstName || contact.name || "friend";
    const body = customBody
      ? personalizeBirthday(customBody, contact)
      : DEFAULT_BIRTHDAY_BODY(name);

    try {
      await resend.emails.send({
        from: "DPS CRM <appointments@dpstaxpro.com>",
        to: contact.email,
        subject: `Happy Birthday, ${name}! 🎂`,
        text: body,
      });

      contact.lastBirthdaySentDate = etDate;
      await contact.save();
      sent += 1;
      await sleep(SEND_GAP_MS);
      console.log("Birthday email sent to", contact.email);
    } catch (emailError) {
      console.error("Birthday email failed for", contact.email, emailError);
    }
  }

  if (sent > 0) {
    logAudit({
      staffEmail: "scheduler",
      action: "birthday.tick",
      targetType: "contacts",
      details: `${sent} birthday email(s) sent on ${etDate}`,
    });
  }

  return { sent, date: etDate };
}

export const startBirthdayScheduler = () => {
  if (!process.env.RESEND_API_KEY) {
    console.log("Birthday scheduler disabled: RESEND_API_KEY missing.");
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
