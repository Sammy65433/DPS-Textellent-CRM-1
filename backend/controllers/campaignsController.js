import mongoose from "mongoose";
import Campaign from "../models/Campaign.js";
import Contact from "../models/Contact.js";
import Template from "../models/Template.js";
import Message from "../models/Message.js";
import { Resend } from "resend";
import { sendSms } from "../services/twilioService.js";
import { logAudit } from "../services/auditLog.js";

const DPS_SCOPE = "user123";
const SEND_GAP_MS = 150; // gentle pacing between outbound messages
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function personalize(text, contact) {
  return String(text ?? "")
    .replace(/{{firstName}}/g, contact.firstName || "")
    .replace(/{{lastName}}/g, contact.lastName || "")
    .replace(/{{fullName}}/g, `${contact.firstName || ""} ${contact.lastName || ""}`.trim())
    .replace(/{{companyName}}/g, "DPS Professional Tax Services")
    .replace(/{{companyPhone}}/g, "(973) 327-2340")
    .replace(/{{companyEmail}}/g, "info@DPStaxpro.com")
    .replace(/{{companyAddress}}/g, "1811 Springfield Ave, Maplewood, NJ")
    .replace(/{{companyWebsite}}/g, "https://www.dpstaxpro.com");
}

// Sends a campaign's email and/or SMS to all recipients.
// Returns counts; per-recipient failures are logged and counted, not thrown.
async function deliverCampaign(campaign) {
  if (!campaign.populate) return { sentCount: 0, failedCount: 0 };
  await campaign.populate("templateId contactIds");

  const contacts = Array.isArray(campaign.contactIds) ? campaign.contactIds : [];
  let body = campaign.body || "";
  if (!body && campaign.templateId?.body) body = campaign.templateId.body;
  const subject = campaign.subject || campaign.name || "DPS Update";

  let sentCount = 0;
  let failedCount = 0;

  if ((campaign.type === "email" || campaign.type === "both") && process.env.RESEND_API_KEY) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    for (const contact of contacts) {
      if (!contact.email) continue;
      try {
        const result = await resend.emails.send({
          from: "DPS CRM <appointments@dpstaxpro.com>",
          to: contact.email,
          subject: personalize(subject, contact),
          text: personalize(body, contact),
        });
        if (result?.error) throw new Error(result.error.message || "Resend error");
        sentCount++;
        await sleep(SEND_GAP_MS);
      } catch (e) {
        failedCount++;
        console.error(`Campaign email failed for ${contact.email}:`, e.message || e);
      }
    }
  }

  if (campaign.type === "sms" || campaign.type === "both") {
    for (const contact of contacts) {
      if (!contact.phone) continue;
      const text = personalize(body, contact);
      if (!text) continue;
      try {
        const sms = await sendSms(contact.phone, text);
        sentCount++;
        await sleep(SEND_GAP_MS);
        await Message.create({
          userId: DPS_SCOPE,
          contactId: contact._id,
          toPhone: contact.phone,
          fromPhone: process.env.TWILIO_PHONE_NUMBER || "",
          body: text,
          direction: "outbound",
          status: sms?.status || "sent",
          twilioSid: sms?.sid || null,
        }).catch((e) => console.error("Campaign SMS log failed:", e.message));
      } catch (e) {
        failedCount++;
        console.error(`Campaign SMS failed for ${contact.phone}:`, e.message || e);
      }
    }
  }

  return { sentCount, failedCount };
}

function parseScheduledAt(value) {
  if (value === undefined || value === null || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function scheduleFields(value) {
  const scheduledAt = parseScheduledAt(value);
  if (!scheduledAt) return { status: "draft", scheduledAt: null };
  return { status: "scheduled", scheduledAt };
}

function validId(value) {
  return mongoose.isValidObjectId(value);
}

function editableFields(body = {}) {
  return {
    name: String(body.name ?? "").trim(),
    body: String(body.body ?? "").trim(),
    subject: String(body.subject ?? "").trim(),
    type: body.type || "sms",
    templateId: body.templateId || null,
    contactIds: body.contactIds,
  };
}

async function validateCampaign(fields) {
  if (!fields.name || fields.name.length > 150) {
    return "Enter a valid campaign name.";
  }

  if (!["sms", "email", "both"].includes(fields.type)) {
    return "Choose a valid campaign type.";
  }

  if (fields.body.length > 10000 || fields.subject.length > 200) {
    return "Campaign content is too long.";
  }

  if (!Array.isArray(fields.contactIds) || !fields.contactIds.length) {
    return "Choose at least one contact.";
  }

  if (
    fields.contactIds.length > 500 ||
    fields.contactIds.some((id) => !validId(id))
  ) {
    return "Invalid campaign contacts.";
  }

  const uniqueIds = [...new Set(fields.contactIds.map(String))];

  const count = await Contact.countDocuments({
    _id: { $in: uniqueIds },
    userId: DPS_SCOPE,
  });

  if (count !== uniqueIds.length) {
    return "One or more contacts are unavailable.";
  }

  if (fields.templateId) {
    if (!validId(fields.templateId)) return "Invalid template ID.";

    const template = await Template.exists({
      _id: fields.templateId,
      userId: DPS_SCOPE,
    });

    if (!template) return "Template not found.";
  }

  if (!fields.body && !fields.templateId) {
    return "Enter a message or choose a template.";
  }

  return null;
}

// Called by the campaign scheduler for due "scheduled" campaigns.
// Marks the campaign "sending" first so a slow blast can't be picked up
// again by the next scheduler tick and double-send.
export async function processCampaignSend(campaign) {
  if (!campaign || campaign.status === "sent") return { skipped: true };
  campaign.status = "sending";
  await campaign.save();
  try {
    const { sentCount, failedCount } = await deliverCampaign(campaign);
    campaign.status = "sent";
    campaign.sentAt = new Date();
    await campaign.save();
    logAudit({
      staffEmail: "scheduler",
      action: "campaign.send",
      targetType: "campaign",
      targetId: campaign._id,
      details: `"${campaign.name}" scheduled send: ${sentCount} ok, ${failedCount} failed`,
    });
    console.log(`Scheduled campaign "${campaign.name}" sent: ${sentCount} ok, ${failedCount} failed.`);
    return { sentCount, failedCount };
  } catch (error) {
    campaign.status = "failed";
    await campaign.save().catch(() => {});
    logAudit({
      staffEmail: "scheduler",
      action: "campaign.send",
      targetType: "campaign",
      targetId: campaign._id,
      details: `"${campaign.name}" scheduled send FAILED: ${error.message}`,
    });
    console.error(`Scheduled campaign "${campaign.name}" failed:`, error.message);
    return { error: error.message };
  }
}

export async function createCampaign(req, res) {
  try {
    const fields = editableFields(req.body);
    const validationError = await validateCampaign(fields);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const campaign = await Campaign.create({
      ...fields,
      userId: DPS_SCOPE,
      ...scheduleFields(req.body?.scheduledAt),
    });

    return res.status(201).json(campaign);
  } catch (error) {
    console.error("Create campaign failed:", error);
    return res.status(500).json({ error: "Failed to create campaign." });
  }
}

export async function getCampaigns(_req, res) {
  try {
    const campaigns = await Campaign.find({ userId: DPS_SCOPE })
      .sort({ createdAt: -1 })
      .populate("templateId")
      .populate("contactIds");

    return res.json(campaigns);
  } catch (error) {
    console.error("Get campaigns failed:", error);
    return res.status(500).json({ error: "Failed to fetch campaigns." });
  }
}

export async function getCampaignById(req, res) {
  if (!validId(req.params.id)) {
    return res.status(400).json({ error: "Invalid campaign ID." });
  }

  try {
    const campaign = await Campaign.findOne({
      _id: req.params.id,
      userId: DPS_SCOPE,
    })
      .populate("templateId")
      .populate("contactIds");

    if (!campaign) {
      return res.status(404).json({ error: "Campaign not found." });
    }

    return res.json(campaign);
  } catch (error) {
    console.error("Get campaign failed:", error);
    return res.status(500).json({ error: "Failed to fetch campaign." });
  }
}

export async function updateCampaign(req, res) {
  if (!validId(req.params.id)) {
    return res.status(400).json({ error: "Invalid campaign ID." });
  }

  try {
    const existing = await Campaign.findOne({
      _id: req.params.id,
      userId: DPS_SCOPE,
    });

    if (!existing) {
      return res.status(404).json({ error: "Campaign not found." });
    }

    if (existing.status === "sent" || existing.status === "sending") {
      return res.status(409).json({ error: "This campaign cannot be edited in its current state." });
    }

    const fields = editableFields({
      name: req.body?.name ?? existing.name,
      body: req.body?.body ?? existing.body,
      subject: req.body?.subject ?? existing.subject,
      type: req.body?.type ?? existing.type,
      templateId: req.body?.templateId ?? existing.templateId,
      contactIds: req.body?.contactIds ?? existing.contactIds,
    });

    const validationError = await validateCampaign(fields);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const scheduledAtValue =
      req.body?.scheduledAt !== undefined ? req.body.scheduledAt : existing.scheduledAt;

    const updated = await Campaign.findOneAndUpdate(
      { _id: existing._id, userId: DPS_SCOPE },
      {
        $set: {
          ...fields,
          ...scheduleFields(scheduledAtValue),
        },
      },
      { new: true, runValidators: true }
    )
      .populate("templateId")
      .populate("contactIds");

    return res.json(updated);
  } catch (error) {
    console.error("Update campaign failed:", error);
    return res.status(500).json({ error: "Failed to update campaign." });
  }
}

export async function deleteCampaign(req, res) {
  if (!validId(req.params.id)) {
    return res.status(400).json({ error: "Invalid campaign ID." });
  }

  try {
    const deleted = await Campaign.findOneAndDelete({
      _id: req.params.id,
      userId: DPS_SCOPE,
    });

    if (!deleted) {
      return res.status(404).json({
        error: "Campaign not found.",
      });
    }

    return res.json({ success: true, message: "Campaign deleted." });
  } catch (error) {
    console.error("Delete campaign failed:", error);
    return res.status(500).json({ error: "Failed to delete campaign." });
  }
}

export async function sendCampaign(req, res) {
  if (!validId(req.params.id)) {
    return res.status(400).json({ error: "Invalid campaign ID." });
  }

  try {
    const campaign = await Campaign.findOne({
      _id: req.params.id,
      userId: DPS_SCOPE,
    }).populate("templateId").populate("contactIds");

    if (!campaign) {
      return res.status(404).json({ error: "Campaign not found." });
    }

    if (campaign.status === "sent") {
      return res.status(409).json({ error: "Campaign already sent." });
    }
    if (campaign.status === "sending") {
      return res.status(409).json({ error: "Campaign is already being sent." });
    }

    const contacts = Array.isArray(campaign.contactIds) ? campaign.contactIds : [];
    if (contacts.length === 0) {
      return res.status(400).json({ error: "No recipients." });
    }

    campaign.status = "sending";
    await campaign.save();

    let sentCount = 0;
    let failedCount = 0;
    try {
      ({ sentCount, failedCount } = await deliverCampaign(campaign));

      campaign.status = "sent";
      campaign.sentAt = new Date();
      await campaign.save();
    } catch (sendError) {
      campaign.status = campaign.scheduledAt && campaign.scheduledAt > new Date() ? "scheduled" : "failed";
      await campaign.save().catch(() => {});
      throw sendError;
    }

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "campaign.send",
      targetType: "campaign",
      targetId: campaign._id,
      details: `"${campaign.name}": ${sentCount} ok, ${failedCount} failed`,
    });

    const suffix = failedCount ? ` (${failedCount} failed)` : "";
    return res.json({
      success: true,
      message: `Campaign sent to ${sentCount} recipient(s)${suffix}.`,
      sentCount,
      failedCount,
    });
  } catch (error) {
    console.error("Send campaign failed:", error);
    return res.status(500).json({ error: "Failed to send campaign." });
  }
}
