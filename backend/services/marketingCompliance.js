export const SMS_OPT_OUT_KEYWORDS = new Set([
  "stop",
  "stopall",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
]);

export const SMS_OPT_IN_KEYWORDS = new Set(["start", "unstop"]);

export function normalizeSmsKeyword(body) {
  return String(body || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

export function classifySmsKeyword(body) {
  const keyword = normalizeSmsKeyword(body);
  if (SMS_OPT_OUT_KEYWORDS.has(keyword)) return { type: "opt_out", keyword };
  if (SMS_OPT_IN_KEYWORDS.has(keyword)) return { type: "opt_in", keyword };
  return null;
}

export function parseConsentValue(value) {
  if (typeof value === "boolean") return value;
  if (value === undefined || value === null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "yes", "y", "1", "opted_in", "opt-in", "consented"].includes(normalized)) return true;
  if (["false", "no", "n", "0", "opted_out", "opt-out", "declined"].includes(normalized)) return false;
  return null;
}

// CRM phones are stored as digits. Twilio sends E.164, so normalize both to
// digits with a leading country code when the number looks like a US 10-digit
// phone. This keeps +1 973... and stored 973... comparable.
export function normalizeSmsPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `1${digits}`;
  return digits.slice(0, 15);
}

export function smsPhoneKey(value) {
  const normalized = normalizeSmsPhone(value);
  return normalized.length >= 10 ? normalized.slice(-10) : normalized;
}

export function smsPhoneLookupCandidates(value) {
  const normalized = normalizeSmsPhone(value);
  const rawDigits = String(value || "").replace(/\D/g, "");
  const key = smsPhoneKey(value);
  return [...new Set([normalized, rawDigits, key].filter((phone) => /^\d{7,15}$/.test(phone)))];
}

export function appointmentSmsConsent(appointment) {
  if (!appointment || typeof appointment !== "object") {
    return { granted: false, source: "" };
  }

  const candidates = [
    appointment.sms_consent,
    appointment.smsConsent,
    appointment.smsMarketingConsent,
    appointment.marketing_sms_consent,
    appointment.marketingSmsConsent,
    appointment.consent?.sms,
    appointment.consent?.smsMarketing,
    appointment.preferences?.smsMarketing,
  ];

  const granted = candidates.some((value) => parseConsentValue(value) === true);
  return {
    granted,
    source: granted ? "DPS appointment booking" : "",
  };
}

export function appointmentEmailConsent(appointment) {
  if (!appointment || typeof appointment !== "object") {
    return { granted: false, source: "" };
  }

  const candidates = [
    appointment.email_consent,
    appointment.emailConsent,
    appointment.emailMarketingConsent,
    appointment.marketing_email_consent,
    appointment.marketingEmailConsent,
    appointment.consent?.email,
    appointment.consent?.emailMarketing,
    appointment.preferences?.emailMarketing,
  ];

  const granted = candidates.some((value) => parseConsentValue(value) === true);
  return {
    granted,
    source: granted ? "DPS appointment booking" : "",
  };
}

export function smsMarketingEligible(contact, suppressedPhones) {
  if (!contact?.phone || contact.smsMarketingConsent !== true || contact.smsOptedOutAt) {
    return false;
  }

  if (suppressedPhones instanceof Set) {
    const normalized = normalizeSmsPhone(contact.phone);
    const key = smsPhoneKey(contact.phone);
    if (suppressedPhones.has(normalized) || suppressedPhones.has(key)) return false;
  }

  return true;
}

export function emailMarketingEligible(contact) {
  return Boolean(
    contact?.email &&
      contact.emailMarketingConsent === true &&
      !contact.emailOptedOutAt
  );
}

export function campaignEligibility(contact, type, suppressedPhones) {
  const wantsSms = type === "sms" || type === "both";
  const wantsEmail = type === "email" || type === "both";

  return {
    sms: wantsSms && smsMarketingEligible(contact, suppressedPhones),
    email: wantsEmail && emailMarketingEligible(contact),
  };
}
