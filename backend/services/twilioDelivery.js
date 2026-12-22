import Campaign from "../models/Campaign.js";
import Message from "../models/Message.js";
import { recordSmsOptOut } from "./smsSuppression.js";

const DPS_SCOPE = "user123";

const STATUS_MAP = {
  accepted: "sent",
  queued: "queued",
  sending: "sent",
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
  undelivered: "undelivered",
  canceled: "canceled",
};

function callbackStatus(payload) {
  const raw = String(
    payload?.MessageStatus || payload?.SmsStatus || payload?.status || ""
  ).trim().toLowerCase();
  return STATUS_MAP[raw] || raw || "sent";
}

function isTerminalFailure(status) {
  return ["failed", "undelivered", "canceled"].includes(status);
}

function isDelivered(status) {
  return ["delivered", "read"].includes(status);
}

async function adjustCampaignDeliveryStats(campaignId, adjustment) {
  if (!campaignId || !adjustment) return;
  await Campaign.updateOne(
    { _id: campaignId, userId: DPS_SCOPE },
    {
      $inc: { [`sendStats.sms.${adjustment.key}`]: adjustment.amount },
      $set: { "sendStats.updatedAt": new Date() },
    }
  ).catch((error) => {
    console.error("Campaign delivery stat update failed:", error?.message || error);
  });
}

export async function handleTwilioStatusCallback(payload = {}) {
  const sid = String(payload.MessageSid || payload.SmsSid || payload.messageSid || "").trim();
  if (!sid) return { matched: false };

  const message = await Message.findOne({
    userId: DPS_SCOPE,
    twilioSid: sid,
    direction: "outbound",
  });

  if (!message) return { matched: false };

  if (String(payload.ErrorCode || "") === "21610") {
    await recordSmsOptOut(message.toPhone, {
      source: "twilio_error",
      keyword: "21610",
    }).catch((error) => {
      console.error("SMS suppression update from Twilio error failed:", error?.message || error);
    });
  }

  const status = callbackStatus(payload);
  const previousStatus = message.status;
  const now = new Date();
  const update = {
    status,
    lastErrorCode: payload.ErrorCode ? String(payload.ErrorCode) : message.lastErrorCode || "",
  };

  if (isDelivered(status)) update.deliveredAt = now;
  if (isTerminalFailure(status)) update.failedAt = now;

  const wasTerminal = isTerminalFailure(previousStatus) || isDelivered(previousStatus);
  const regressesTerminal = wasTerminal && !isTerminalFailure(status) && !isDelivered(status);
  if (regressesTerminal) {
    return { matched: true, messageId: message._id, status: previousStatus };
  }

  const becameTerminalFailure = isTerminalFailure(status) && !wasTerminal;
  const becameDelivered = isDelivered(status) && !isDelivered(previousStatus);

  await Message.updateOne({ _id: message._id }, { $set: update });

  if (message.campaignId) {
    if (becameDelivered) {
      await adjustCampaignDeliveryStats(message.campaignId, { key: "delivered", amount: 1 });
    }
    if (becameTerminalFailure) {
      await adjustCampaignDeliveryStats(message.campaignId, { key: "failed", amount: 1 });
    }
  }

  return { matched: true, messageId: message._id, status };
}
