import { COMPANY_INFO } from "./placeholders.js";

export const DPS_ADDRESS = "1811 Springfield Ave, Maplewood, NJ 07040";

// Appended to every outbound SMS so clients always see who is texting them.
export function smsSignature() {
  return `\n\n—\n${COMPANY_INFO.companyName}\n${DPS_ADDRESS}\n${COMPANY_INFO.companyPhone}`;
}

// Appended to plain-text outbound email bodies.
export function emailSignatureText() {
  return `\n\n--\n${COMPANY_INFO.companyName}\n${DPS_ADDRESS}\n${COMPANY_INFO.companyPhone} · ${COMPANY_INFO.companyEmail} · ${COMPANY_INFO.companyWebsite}`;
}

// Appended to HTML outbound email bodies.
export function emailSignatureHtml() {
  return `<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0"/><p style="font-size:12px;color:#6b7280;line-height:1.6">${COMPANY_INFO.companyName}<br/>${DPS_ADDRESS}<br/>${COMPANY_INFO.companyPhone} &middot; ${COMPANY_INFO.companyEmail} &middot; <a href="${COMPANY_INFO.companyWebsite}">dpstaxpro.com</a></p>`;
}
