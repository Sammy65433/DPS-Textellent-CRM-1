import Campaign from "../models/Campaign.js";
import Contact from "../models/Contact.js";
import Media from "../models/Media.js";
import Message from "../models/Message.js";
import { getPublicBaseUrl, sendSms } from "./twilioService.js";
import { getSuppressedPhoneSet, isSmsSuppressed, recordSmsOptOut } from "./smsSuppression.js";
import {
  campaignEligibility,
  smsPhoneLookupCandidates,
} from "./marketingCompliance.js";

const DPS_SCOPE = "user123";
const DEFAULT_MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];
const STALE_CLAIM_MS = 5 * 60_000;
const MARKETING_SMS_SOURCES = new Set(["campaign", "birthday", "win_back"]);

const PERMANENT_SMS_ERROR_CODES = new Set([
  "21211", // Invalid 'To' phone number
  "21408", // Region not enabled
  "21610", // Attempt to send to unsubscribed recipient
  "21612", // 'To' number is not reachable
  "21614", // 'To' number is not a valid mobile number
]);

export function smsRetryDelayMs(completedAttempts) {
  const index = Math.max(0, Number(completedAttempts) - 1);
  return RETRY_DELAYS_MS[Math.min(index, RETRY_DELAYS_MS.length - 1)];
}

export function smsErrorCode(error) {
  return String(error?.code || error?.status || error?.response?.status || "").trim();
}

export function isPermanentSmsError(error) {
  const code = smsErrorCode(error);
  if (PERMANENT_SMS_ERROR_CODES.has(code)) return true;
  return Number(error?.status) === 400 && PERMANENT_SMS_ERROR_CODES.has(code);
}

async function adjustCampaignSmsStats(campaignId, adjustments) {
  if (!campaignId) return;
  const update = {};
  for (const [key, amount] of Object.entries(adjustments)) {
    if (!amount) continue;
    update[`sendStats.sms.${key}`] = amount;
  }
  if (!Object.keys(update).length) return;

  await Campaign.updateOne(
    { _id: campaignId, userId: DPS_SCOPE },
    { $inc: update }
  ).catch((error) => {
    console.error("Campaign retry stat update failed:", error?.message || error);
  });
}

async function retryStillEligible(message) {
  if (await isSmsSuppressed(message.toPhone)) return false;

  const requiresMarketingConsent =
    Boolean(message.campaignId) || MARKETING_SMS_SOURCES.has(message.source);
  if (!requiresMarketingConsent) {
    if (!message.contactId) return true;
    const contact = await Contact.findOne({
      _id: message.contactId,
      userId: DPS_SCOPE,
    }).lean();
    return contact ? !contact.smsOptedOutAt : true;
  }

  const contact = message.contactId
    ? await Contact.findOne({ _id: message.contactId, userId: DPS_SCOPE }).lean()
    : await Contact.findOne({
        userId: DPS_SCOPE,
        phone: { $in: smsPhoneLookupCandidates(message.toPhone) },
      }).lean();

  if (!contact) return false;
  const suppressed = await getSuppressedPhoneSet([contact.phone]);
  const eligibility = campaignEligibility(contact, "sms", suppressed);
  return eligibility.sms;
}

// Stored mediaUrls embed the public base URL from send time. If PUBLIC_API_URL
// (or the Render fallback) changes later, those links 404 — so retries rebuild
// the URLs from mediaIds against the current base URL and only fall back to
// the stored URLs when the base URL is unavailable.
async function resolveRetryMediaUrls(message) {
  const stored = Array.isArray(message.mediaUrls) ? message.mediaUrls : [];
  const ids = (Array.isArray(message.mediaIds) ? message.mediaIds : [])
    .map((id) => String(id))
    .filter(Boolean);
  if (!ids.length) return stored;

  const base = getPublicBaseUrl();
  if (!base) return stored;

  try {
    const docs = await Media.find({
      _id: { $in: ids },
      userId: DPS_SCOPE,
    }).select("_id").lean();
    const found = new Set(docs.map((doc) => String(doc._id)));
    const urls = ids.filter((id) => found.has(id)).map((id) => `${base}/api/media/${id}/file`);
    return urls.length ? urls : stored;
  } catch (error) {
    console.error("Retry media URL rebuild failed:", error?.message || error);
    return stored;
  }
}

async function finishRetry(message, { status, error = null, retry = false, suppressed = false }) {
  const now = new Date();
  const attempts = Number(message.attemptCount || 0);
  const maxAttempts = Number(message.maxAttempts || DEFAULT_MAX_ATTEMPTS);
  const permanent = error ? isPermanentSmsError(error) : false;
  const exhausted = attempts >= maxAttempts;

  const update = {
    status,
    nextRetryAt: retry ? new Date(now.getTime() + smsRetryDelayMs(attempts)) : null,
    retryClaimedAt: null,
    lastAttemptAt: now,
    lastError: error ? String(error?.message || error).slice(0, 1000) : "",
    lastErrorCode: error ? smsErrorCode(error) : "",
  };

  if (["delivered", "read", "failed", "undelivered", "suppressed"].includes(status)) {
    update.failedAt = now;
  }

  await Message.updateOne({ _id: message._id }, { $set: update });

  if (message.campaignId) {
    if (suppressed) {
      await adjustCampaignSmsStats(message.campaignId, { retries: -1, skipped: 1 });
    } else if (retry) {
      // Still pending; retries count remains unchanged.
    } else if (status === "failed" || exhausted || permanent) {
      await adjustCampaignSmsStats(message.campaignId, { retries: -1, failed: 1 });
    } else {
      await adjustCampaignSmsStats(message.campaignId, { retries: -1, sent: 1 });
    }
  }
}

export async function processDueSmsRetries(limit = 25) {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_CLAIM_MS);

  const candidates = await Message.find({
    userId: DPS_SCOPE,
    direction: "outbound",
    retryable: true,
    $or: [
      { status: "send_failed", nextRetryAt: { $lte: now } },
      { status: "retrying", retryClaimedAt: { $lte: staleBefore } },
    ],
  })
    .sort({ nextRetryAt: 1, createdAt: 1 })
    .limit(Math.max(1, Math.min(Number(limit) || 25, 100)))
    .lean();

  let processed = 0;
  for (const candidate of candidates) {
    const alreadyClaimed = candidate.status === "retrying";
    const claim = await Message.findOneAndUpdate(
      { _id: candidate._id, status: candidate.status },
      {
        $set: {
          status: "retrying",
          retryClaimedAt: now,
          lastAttemptAt: now,
        },
        ...(alreadyClaimed ? {} : { $inc: { attemptCount: 1 } }),
      },
      { new: true }
    );

    if (!claim) continue;
    processed += 1;

    try {
      const eligible = await retryStillEligible(claim);
      if (!eligible) {
        await finishRetry(claim, {
          status: "suppressed",
          error: new Error("Recipient is opted out or no longer eligible."),
          suppressed: true,
        });
        continue;
      }

      const mediaUrls = await resolveRetryMediaUrls(claim);
      const sms = await sendSms(claim.toPhone, claim.body, mediaUrls);
      const acceptedStatus = sms?.status || "sent";
      await Message.updateOne(
        { _id: claim._id },
        {
          $set: {
            status: acceptedStatus,
            twilioSid: sms?.sid || claim.twilioSid || null,
            nextRetryAt: null,
            retryClaimedAt: null,
            lastAttemptAt: new Date(),
            lastError: "",
            lastErrorCode: "",
          },
        }
      );

      if (claim.campaignId) {
        await adjustCampaignSmsStats(claim.campaignId, { retries: -1, sent: 1 });
      }
    } catch (error) {
      if (smsErrorCode(error) === "21610") {
        await recordSmsOptOut(claim.toPhone, {
          source: "twilio_error",
          keyword: "21610",
        }).catch((suppressionError) => {
          console.error("Retry SMS suppression update failed:", suppressionError?.message || suppressionError);
        });
      }

      const attempts = Number(claim.attemptCount || 0);
      const maxAttempts = Number(claim.maxAttempts || DEFAULT_MAX_ATTEMPTS);
      const shouldRetry = !isPermanentSmsError(error) && attempts < maxAttempts;
      await finishRetry(claim, {
        status: shouldRetry ? "send_failed" : "failed",
        error,
        retry: shouldRetry,
      });
      console.error(`SMS retry failed for message ${claim._id}:`, error?.message || error);
    }
  }

  return { processed };
}

export const startSmsRetryScheduler = () => {
  const tick = async () => {
    try {
      await processDueSmsRetries();
    } catch (error) {
      console.error("SMS retry scheduler error:", error?.message || error);
    }
  };

  tick();
  setInterval(tick, 60_000);
  console.log("SMS retry scheduler started.");
};
