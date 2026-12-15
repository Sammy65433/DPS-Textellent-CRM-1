import mongoose from "mongoose";
import { sendSms } from "../services/twilioService.js";
import { maybeSendSmsAutoReply } from "../services/autoReply.js";
import { logAudit } from "../services/auditLog.js";
import Message from "../models/Message.js";
import Contact from "../models/Contact.js";
import Template from "../models/Template.js";
import Media from "../models/Media.js";

const DPS_SCOPE = "user123";

const COMPANY_INFO = {
  companyName: "DPS Professional Tax Services",
  companyPhone: "(973) 327-2340",
  companyEmail: "info@DPStaxpro.com",
  companyAddress: "1811 Springfield Ave, Maplewood, NJ",
  companyWebsite: "https://www.dpstaxpro.com",
};

function validId(value) {
  return mongoose.isValidObjectId(value);
}

function renderPlaceholders(text, contact) {
  let result = String(text ?? "")
    .replace(/{{firstName}}/g, contact?.firstName || "")
    .replace(/{{lastName}}/g, contact?.lastName || "")
    .replace(/{{fullName}}/g, `${contact?.firstName || ""} ${contact?.lastName || ""}`.trim());
  for (const [key, val] of Object.entries(COMPANY_INFO)) {
    result = result.replace(new RegExp(`{{${key}}}`, "g"), val);
  }
  return result;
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

    const baseUrl = (
      process.env.PUBLIC_API_URL ||
      `${req.protocol}://${req.get("host")}`
    ).replace(/\/$/, "");
    const mediaUrls = mediaDocs.map(
      (m) => `${baseUrl}/api/media/${m._id}/file`
    );

    let twilioMessage;
    try {
      twilioMessage = await sendSms(contact.phone, finalBody, mediaUrls);
    } catch (smsError) {
      console.error("Twilio send failed:", smsError?.message || smsError);
      return res.status(502).json({
        error:
          "SMS provider error — the message was not sent. Check the Twilio account status and credentials.",
      });
    }

    const savedMessage = await Message.create({
      userId: DPS_SCOPE,
      contactId: contact._id,
      toPhone: contact.phone,
      fromPhone: process.env.TWILIO_PHONE_NUMBER,
      body: finalBody,
      direction: "outbound",
      status: twilioMessage.status || "sent",
      twilioSid: twilioMessage.sid,
      mediaIds: mediaDocs.map((m) => m._id),
    });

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
      twilioSid: twilioMessage.sid,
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

    return res.json(messages);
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
