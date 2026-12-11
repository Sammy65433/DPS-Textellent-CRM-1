import twilio from "twilio";
import dotenv from "dotenv";

dotenv.config();

const isMock = process.env.MOCK_SMS === "true";

let client = null;
if (!isMock) {
  client = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

// CRM contacts store digits only (7-15 chars, no +). Twilio requires E.164.
function toE164(phone) {
  const raw = String(phone || "").trim();
  if (!raw) return raw;
  if (raw.startsWith("+")) return raw;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

export const sendSms = async (to, body) => {
  if (isMock) {
    console.log("MOCK SMS sent:", { to, body });

    return {
      sid: `mock-${Date.now()}`,
      status: "sent",
    };
  }

  return await client.messages.create({
    body,
    from: toE164(process.env.TWILIO_PHONE_NUMBER),
    to: toE164(to),
  });
};
