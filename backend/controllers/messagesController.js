import mongoose from "mongoose";
import { maybeSendSmsAutoReply } from "../services/autoReply.js";
import { logAudit } from "../services/auditLog.js";
import { renderPlaceholders } from "../services/placeholders.js";
import { classifySmsKeyword } from "../services/marketingCompliance.js";
import {
  recordSmsOptIn,
  recordSmsOptOut,
  isSmsSuppressed,
} from "../services/smsSuppression.js";
import { handleTwilioStatusCallback } from "../services/twilioDelivery.js";
import { getPublicBaseUrl } from "../services/twilioService.js";
import { sendTrackedSms } from "../services/trackedSms.js";
import Message from "../models/Message.js";
import CallLog from "../models/CallLog.js";
import Contact from "../models/Contact.js";
import Template from "../models/Template.js";
import Media from "../models/Media.js";

const DPS_SCOPE = "user123";

function validId(value) {
  return mongoose.isValidObjectId(value);
}

export async function sendMessage(req, res) {
  const { contactId, body, templateId, mediaIds } = req.body ?? {};

  if (!validId(contactId)) {
    return res.status(400).json({ error: "Choose a valid contact." });
  }

  try {
    const contact = await Contact.findOne({
      _id: contactId,
      userId: DPS_SCOPE,
    });

    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    let finalBody = String(body ?? "").trim();

    if (templateId) {
      if (!validId(templateId)) {
        return res.status(400).json({ error: "Invalid template ID." });
      }

      const template = await Template.findOne({
        _id: templateId,
        userId: DPS_SCOPE,
      });

      if (!template) {
        return res.status(404).json({ error: "Template not found." });
      }

      if (!finalBody) finalBody = template.body;
    }

    finalBody = renderPlaceholders(finalBody, contact);

    if ((!finalBody || finalBody.length > 1600) && !Array.isArray(mediaIds)) {
      return res.status(400).json({ error: "Enter a valid message." });
    }
    if (finalBody && finalBody.length > 1600) {
      return res.status(400).json({ error: "Message is too long (max 1600 characters)." });
    }

    // Resolve attached media into publicly reachable URLs for MMS.
    let mediaDocs = [];
    if (Array.isArray(mediaIds) && mediaIds.length) {
      const ids = mediaIds.filter((id) => validId(id)).slice(0, 10);
      if (!ids.length) {
        return res.status(400).json({ error: "Invalid media attachment." });
      }
      mediaDocs = await Media.find({ _id: { $in: ids }, userId: DPS_SCOPE });
      if (mediaDocs.length !== ids.length) {
        return res.status(400).json({ error: "One or more media files were not found." });
      }
    }

    if (!finalBody && !mediaDocs.length) {
      return res.status(400).json({ error: "Enter a message or attach media." });
    }

    if (!contact.phone) {
      return res.status(400).json({ error: "Contact has no phone number." });
    }

    if (contact.smsOptedOutAt || (await isSmsSuppressed(contact.phone))) {
      return res.status(409).json({
        error: "This contact has opted out of SMS messages.",
      });
    }

    const baseUrl = (
      getPublicBaseUrl() ||
      `${req.protocol}://${req.get("host")}`
    ).replace(/\/$/, "");
    const mediaUrls = mediaDocs.map(
      (m) => `${baseUrl}/api/media/${m._id}/file`
    );

    let result;
    try {
      result = await sendTrackedSms({
        toPhone: contact.phone,
        body: finalBody || " ",
        contactId: contact._id,
        source: "manual",
        retryable: false,
        mediaUrls,
        mediaIds: mediaDocs.map((m) => m._id),
      });
    } catch (smsError) {
      console.error("Twilio send failed:", smsError?.message || smsError);
      return res.status(502).json({
        error:
          "SMS provider error — the message was not sent. Check the Twilio account status and credentials.",
      });
    }

    if (!result.ok) {
      return res.status(502).json({
        error:
          "SMS provider error — the message was not sent. Check the Twilio account status and credentials.",
      });
    }

    const savedMessage = result.message;

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "sms.send",
      targetType: "contact",
      targetId: contactId,
      details: `to ${contact.phone}`,
    });

    return res.json({
      success: true,
      message: "SMS sent and logged.",
      twilioSid: result.sms?.sid || result.message?.twilioSid || null,
      dbMessage: savedMessage,
    });
  } catch (error) {
    console.error("Send SMS failed:", error);
    return res.status(500).json({ error: "Failed to send SMS." });
  }
}

export async function getMessages(_req, res) {
  try {
    const messages = await Message.find({
      userId: DPS_SCOPE,
    })
      .sort({ createdAt: -1 })
      .populate("contactId")
      .populate({ path: "mediaIds", select: "filename mimeType size createdAt" });

    return res.json(messages);
  } catch (error) {
    console.error("Get messages failed:", error);
    return res.status(500).json({ error: "Failed to fetch messages." });
  }
}

export async function getMessagesByContact(req, res) {
  if (!validId(req.params.contactId)) {
    return res.status(400).json({ error: "Invalid contact ID." });
  }

  try {
    const contact = await Contact.findOne({
      _id: req.params.contactId,
      userId: DPS_SCOPE,
    });

    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    const messages = await Message.find({
      userId: DPS_SCOPE,
      contactId: contact._id,
    })
      .sort({ createdAt: 1 })
      .populate({ path: "mediaIds", select: "filename mimeType size createdAt" });

    // Surface voice calls in the same timeline as SMS. These are read-only
    // pseudo-entries (isCall) — they are not Message documents and can't be
    // deleted through the message endpoints.
    const calls = await CallLog.find({
      userId: DPS_SCOPE,
      contactId: contact._id,
    })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean();

    const callEntries = calls.map((call) => ({
      _id: `call-${call._id}`,
      isCall: true,
      direction: "inbound",
      body: `Incoming call${call.durationSec ? ` — ${Math.floor(call.durationSec / 60)}m ${call.durationSec % 60}s` : ""}`,
      status: call.status,
      createdAt: call.createdAt,
    }));

    const feed = [...messages, ...callEntries].sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );

    return res.json(feed);
  } catch (error) {
    console.error("Get contact messages failed:", error);
    return res.status(500).json({ error: "Failed to fetch messages." });
  }
}

export async function deleteMessage(req, res) {
  if (!validId(req.params.id)) {
    return res.status(400).json({ error: "Invalid message ID." });
  }

  try {
    const deleted = await Message.findOneAndDelete({
      _id: req.params.id,
      userId: DPS_SCOPE,
    });

    if (!deleted) {
      return res.status(404).json({ error: "Message not found." });
    }

    return res.json({ success: true, message: "Message deleted." });
  } catch (error) {
    console.error("Delete message failed:", error);
    return res.status(500).json({ error: "Failed to delete message." });
  }
}

export async function deleteMessagesByContact(req, res) {
  if (!validId(req.params.contactId)) {
    return res.status(400).json({ error: "Invalid contact ID." });
  }

  try {
    const contact = await Contact.findOne({
      _id: req.params.contactId,
      userId: DPS_SCOPE,
    });

    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    const result = await Message.deleteMany({
      userId: DPS_SCOPE,
      contactId: contact._id,
    });

    return res.json({
      success: true,
      message: "Conversation deleted.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    console.error("Delete conversation failed:", error);
    return res.status(500).json({ error: "Failed to delete conversation." });
  }
}

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

function sendEmptyTwiml(res) {
  return res.type("text/xml").send(EMPTY_TWIML);
}

export async function handleSmsStatusCallback(req, res) {
  try {
    await handleTwilioStatusCallback(req.body ?? {});
  } catch (error) {
    console.error("SMS status callback failed:", error?.message || error);
  }
  return sendEmptyTwiml(res);
}

// Contacts store digits only (7-15 chars, no +). Twilio sends E.164 like
// +19735551234, so match on the full digit string or the last 10 digits
// (covers US numbers stored without the country code).
async function findContactByPhone(fromDigits) {
  const candidates = [...new Set([fromDigits, fromDigits.slice(-10)])].filter(
    (p) => /^\d{7,15}$/.test(p)
  );

  if (!candidates.length) return null;

  return Contact.findOne({
    userId: DPS_SCOPE,
    phone: { $in: candidates },
  });
}

export async function receiveMessage(req, res) {
  const params = req.body ?? {};
  const messageSid = String(params.MessageSid || "").trim();
  const from = String(params.From || "").replace(/\D/g, "");
  const to = String(params.To || "").replace(/\D/g, "");
  const text = String(params.Body ?? "").trim();

  if (!messageSid || !from || !to) {
    return sendEmptyTwiml(res);
  }

  try {
    const keywordAction = classifySmsKeyword(text);
    if (keywordAction?.type === "opt_out") {
      await recordSmsOptOut(from, {
        source: "twilio_keyword",
        keyword: keywordAction.keyword,
      });
      logAudit({
        action: "sms.opt_out",
        targetType: "phone",
        targetId: from,
        details: `keyword ${keywordAction.keyword}`,
      });
    } else if (keywordAction?.type === "opt_in") {
      await recordSmsOptIn(from, {
        source: "twilio_keyword",
        keyword: keywordAction.keyword,
      });
      logAudit({
        action: "sms.opt_in",
        targetType: "phone",
        targetId: from,
        details: `keyword ${keywordAction.keyword}`,
      });
    }

    const duplicate = await Message.findOne({
      userId: DPS_SCOPE,
      twilioSid: messageSid,
    });

    if (duplicate) {
      return sendEmptyTwiml(res);
    }

    const contact = await findContactByPhone(from);

    await Message.create({
      userId: DPS_SCOPE,
      contactId: contact?._id ?? null,
      toPhone: to,
      fromPhone: from,
      body: text || "[Media message]",
      direction: "inbound",
      status: "received",
      twilioSid: messageSid,
    });

    console.log(
      "Inbound SMS stored:",
      messageSid,
      "from",
      from,
      contact ? `contact ${contact._id}` : "no matching contact"
    );

    await maybeSendSmsAutoReply({ contact, from, to, body: text });

    return sendEmptyTwiml(res);
  } catch (error) {
    console.error("Inbound SMS failed:", error);
    return res.status(500).type("text/xml").send(EMPTY_TWIML);
  }
}
