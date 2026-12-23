import Message from "../models/Message.js";
import { sendSms } from "./twilioService.js";
import {
  isPermanentSmsError,
  smsErrorCode,
  smsRetryDelayMs,
} from "./smsRetryService.js";
import { recordSmsOptOut } from "./smsSuppression.js";
import { smsSignature } from "./clientSignature.js";

const DPS_SCOPE = "user123";
const TERMINAL_FAILURE_STATUSES = new Set(["failed", "undelivered", "canceled"]);

export async function sendTrackedSms({
  toPhone,
  body,
  contactId = null,
  campaignId = null,
  source = "manual",
  retryable = false,
  fromPhone = process.env.TWILIO_PHONE_NUMBER || "",
  mediaUrls = [],
  mediaIds = [],
}) {
  const now = new Date();
  const maxAttempts = retryable ? 3 : 1;
  const outboundBody = `${body ?? ""}${smsSignature()}`;
  const message = await Message.create({
    userId: DPS_SCOPE,
    contactId,
    campaignId,
    toPhone,
    fromPhone,
    body: outboundBody,
    direction: "outbound",
    status: "queued",
    source,
    mediaUrls,
    mediaIds,
    retryable,
    attemptCount: 1,
    maxAttempts,
    lastAttemptAt: now,
  });

  try {
    const sms = await sendSms(toPhone, outboundBody, mediaUrls);
    const acceptedStatus = sms?.status || "sent";
    const terminalFailure = TERMINAL_FAILURE_STATUSES.has(acceptedStatus);

    await Message.updateOne(
      { _id: message._id },
      {
        $set: {
          status: acceptedStatus,
          twilioSid: sms?.sid || null,
          nextRetryAt: null,
          lastAttemptAt: new Date(),
          ...(terminalFailure ? { failedAt: new Date() } : {}),
        },
      }
    ).catch((error) => {
      console.error("Tracked SMS status update failed:", error?.message || error);
    });

    return {
      ok: !terminalFailure,
      message: {
        ...message.toObject(),
        status: acceptedStatus,
        twilioSid: sms?.sid || null,
      },
      sms,
      status: acceptedStatus,
      terminalFailure,
    };
  } catch (error) {
    if (smsErrorCode(error) === "21610") {
      await recordSmsOptOut(toPhone, {
        source: "twilio_error",
        keyword: "21610",
      }).catch((suppressionError) => {
        console.error("SMS suppression update failed:", suppressionError?.message || suppressionError);
      });
    }

    const shouldRetry =
      retryable &&
      !isPermanentSmsError(error) &&
      Number(message.attemptCount || 1) < Number(message.maxAttempts || maxAttempts);
    const nextRetryAt = shouldRetry
      ? new Date(Date.now() + smsRetryDelayMs(message.attemptCount || 1))
      : null;

    await Message.updateOne(
      { _id: message._id },
      {
        $set: {
          status: shouldRetry ? "send_failed" : "failed",
          nextRetryAt,
          failedAt: shouldRetry ? null : new Date(),
          lastAttemptAt: new Date(),
          lastError: String(error?.message || error).slice(0, 1000),
          lastErrorCode: smsErrorCode(error),
        },
      }
    ).catch((updateError) => {
      console.error("Tracked SMS failure update failed:", updateError?.message || updateError);
    });

    return {
      ok: false,
      message: {
        ...message.toObject(),
        status: shouldRetry ? "send_failed" : "failed",
      },
      error,
      retryScheduled: shouldRetry,
    };
  }
}
