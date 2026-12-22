import Contact from "../models/Contact.js";
import SmsSuppression from "../models/SmsSuppression.js";
import {
  normalizeSmsPhone,
  smsPhoneKey,
  smsPhoneLookupCandidates,
} from "./marketingCompliance.js";

const DPS_SCOPE = "user123";

function suppressionFilter(phone) {
  const normalized = normalizeSmsPhone(phone);
  const key = smsPhoneKey(phone);
  return {
    userId: DPS_SCOPE,
    $or: [{ phone: normalized }, { phoneKey: key }].filter(Boolean),
  };
}

export async function recordSmsOptOut(phone, { source = "twilio_keyword", keyword = "" } = {}) {
  const normalized = normalizeSmsPhone(phone);
  if (!normalized) return null;

  const now = new Date();
  const suppression = await SmsSuppression.findOneAndUpdate(
    { userId: DPS_SCOPE, phone: normalized },
    {
      $set: {
        phoneKey: smsPhoneKey(normalized),
        source,
        keyword: String(keyword || "").slice(0, 50),
        optedOutAt: now,
        optedInAt: null,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  const candidates = smsPhoneLookupCandidates(phone);
  await Contact.updateMany(
    { userId: DPS_SCOPE, phone: { $in: candidates } },
    {
      $set: {
        smsMarketingConsent: false,
        smsOptedOutAt: now,
      },
    }
  );

  return suppression;
}

export async function recordSmsOptIn(phone, { source = "twilio_keyword", keyword = "" } = {}) {
  const normalized = normalizeSmsPhone(phone);
  if (!normalized) return null;

  const now = new Date();
  const suppression = await SmsSuppression.findOneAndUpdate(
    { userId: DPS_SCOPE, phone: normalized },
    {
      $set: {
        phoneKey: smsPhoneKey(normalized),
        source,
        keyword: String(keyword || "").slice(0, 50),
        optedOutAt: null,
        optedInAt: now,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  const candidates = smsPhoneLookupCandidates(phone);
  await Contact.updateMany(
    { userId: DPS_SCOPE, phone: { $in: candidates } },
    {
      $set: {
        smsOptedOutAt: null,
        smsMarketingConsent: true,
        smsConsentSource: source === "twilio_keyword" ? "SMS START" : source,
        smsConsentAt: now,
      },
    }
  );

  return suppression;
}

export async function isSmsSuppressed(phone) {
  const normalized = normalizeSmsPhone(phone);
  if (!normalized) return false;

  const suppression = await SmsSuppression.findOne(suppressionFilter(normalized));
  return Boolean(suppression && !suppression.optedInAt);
}

export async function getSuppressedPhoneSet(phones = []) {
  const normalizedPhones = [...new Set(phones.map(normalizeSmsPhone).filter(Boolean))];
  if (!normalizedPhones.length) return new Set();

  const phoneKeys = [...new Set(normalizedPhones.map(smsPhoneKey).filter(Boolean))];
  const suppressions = await SmsSuppression.find({
    userId: DPS_SCOPE,
    $or: [{ phone: { $in: normalizedPhones } }, { phoneKey: { $in: phoneKeys } }],
  }).select("phone phoneKey optedInAt").lean();

  const suppressed = new Set();
  for (const suppression of suppressions) {
    if (suppression.optedInAt) continue;
    if (suppression.phone) suppressed.add(suppression.phone);
    if (suppression.phoneKey) suppressed.add(suppression.phoneKey);
  }
  return suppressed;
}
