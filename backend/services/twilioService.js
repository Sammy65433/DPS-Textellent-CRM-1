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

// Appended to automated SMS so clients know the Twilio number is text-only
// and where to actually call.
export const TEXT_ONLY_NOTICE =
  "This is a text-only number — please call (973) 327-2340 for assistance.";

export function withTextOnlyNotice(body) {
  const text = String(body || "").trim();
  if (!text || text.includes("text-only number")) return text;
  return `${text}\n\n${TEXT_ONLY_NOTICE}`;
}

export function getPublicBaseUrl() {
  const base = String(
    process.env.PUBLIC_API_URL ||
      process.env.CRM_PUBLIC_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      ""
  ).trim();

  return base ? base.replace(/\/+$/, "") : null;
}

export function getSmsStatusCallbackUrl() {
  const explicit = String(process.env.TWILIO_STATUS_CALLBACK_URL || "").trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const base = getPublicBaseUrl();
  return base ? `${base}/api/messages/status-callback` : null;
}

function smsStatusCallbackParams() {
  const statusCallback = getSmsStatusCallbackUrl();
  return statusCallback
    ? { statusCallback, statusCallbackMethod: "POST" }
    : {};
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

export const sendSms = async (to, body, mediaUrls = []) => {
  const urls = (Array.isArray(mediaUrls) ? mediaUrls : []).filter(Boolean).slice(0, 10);

  if (isMock) {
    console.log("MOCK SMS sent:", { to, body, mediaUrls: urls });

    return {
      sid: `mock-${Date.now()}`,
      status: "sent",
    };
  }

  return await client.messages.create({
    body: body || " ",
    from: toE164(process.env.TWILIO_PHONE_NUMBER),
    to: toE164(to),
    ...smsStatusCallbackParams(),
    ...(urls.length ? { mediaUrl: urls } : {}),
  });
};
