import crypto from "node:crypto";
import { getPublicBaseUrl } from "./twilioService.js";
import { COMPANY_INFO } from "./placeholders.js";
import { DPS_ADDRESS } from "./clientSignature.js";

function unsubscribeSecret() {
  return process.env.UNSUBSCRIBE_SECRET || process.env.JWT_SECRET || "";
}

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload) {
  const secret = unsubscribeSecret();
  if (!secret) return null;
  const body = base64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function createUnsubscribeToken(contactId) {
  return sign({ cid: String(contactId), ch: "email", iat: Date.now() });
}

export function verifyEmailToken(token) {
  const secret = unsubscribeSecret();
  if (!secret || typeof token !== "string") return null;

  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload?.ch !== "email" || !payload?.cid) return null;
    return payload;
  } catch {
    return null;
  }
}

// CAN-SPAM requires a working opt-out in every commercial email. The token is
// a signed contact id — no expiry, so links in old campaigns keep working.
export function unsubscribeUrlForContact(contact) {
  if (!contact?._id) return null;
  const token = createUnsubscribeToken(contact._id);
  const base = getPublicBaseUrl();
  if (!token || !base) return null;
  return `${base}/api/email-preferences/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function marketingEmailFooter(contact) {
  const url = unsubscribeUrlForContact(contact);
  if (!url) return { text: "", html: "", headers: {} };

  return {
    text: `\n\n—\n${COMPANY_INFO.companyName}, ${DPS_ADDRESS}\nYou received this email because you opted in to DPS updates. Unsubscribe: ${url}`,
    html: `<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0"/><p style="font-size:12px;color:#6b7280">${COMPANY_INFO.companyName}, ${DPS_ADDRESS}<br/>You received this email because you opted in to DPS updates. <a href="${url}">Unsubscribe from marketing emails</a></p>`,
    headers: {
      "List-Unsubscribe": `<${url}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
