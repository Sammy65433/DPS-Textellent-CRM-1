import mongoose from "mongoose";
import Campaign from "../models/Campaign.js";
import Contact from "../models/Contact.js";
import Template from "../models/Template.js";
import Message from "../models/Message.js";
import { Resend } from "resend";
import { sendSms } from "../services/twilioService.js";
import { logAudit } from "../services/auditLog.js";
import { renderPlaceholders } from "../services/placeholders.js";
import { getSuppressedPhoneSet, recordSmsOptOut } from "../services/smsSuppression.js";
import {
  campaignEligibility,
} from "../services/marketingCompliance.js";
import {
  isPermanentSmsError,
  smsErrorCode,
  smsRetryDelayMs,
} from "../services/smsRetryService.js";
import { marketingEmailFooter } from "../services/emailCompliance.js";
import { smsSignature } from "../services/clientSignature.js";

const DPS_SCOPE = "user123";
const SEND_GAP_MS = 150; // gentle pacing between outbound messages
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const personalize = renderPlaceholders;

function emptySendStats() {
  return {
    sms: { recipients: 0, sent: 0, delivered: 0, failed: 0, skipped: 0, retries: 0 },
    email: { recipients: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 },
    updatedAt: new Date(),
  };
}

function legacyCounts(stats) {
  return {
    sentCount: stats.sms.sent + stats.email.sent,
    failedCount: stats.sms.failed + stats.email.failed,
  };
}

// Sends a campaign's email and/or SMS to consented, non-suppressed recipients.
// SMS failures are queued for the retry worker; delivery is confirmed later by
// Twilio status callbacks.
async function deliverCampaign(campaign) {
  const stats = emptySendStats();
  if (!campaign.populate) return { stats, ...legacyCounts(stats) };
  await campaign.populate("templateId contactIds");

  const contacts = Array.isArray(campaign.contactIds) ? campaign.contactIds : [];
  const suppressedPhones = await getSuppressedPhoneSet(
    contacts.map((contact) => contact.phone).filter(Boolean)
  );
  const wantsSms = campaign.type === "sms" || campaign.type === "both";
  const wantsEmail = campaign.type === "email" || campaign.type === "both";
  const emailConfigured = Boolean(process.env.RESEND_API_KEY);
  let body = campaign.body || "";
  if (!body && campaign.templateId?.body) body = campaign.templateId.body;
  const subject = campaign.subject || campaign.name || "DPS Update";

  if (wantsEmail && emailConfigured) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    for (const contact of contacts) {
      if (!contact.email) continue;
      const eligibility = campaignEligibility(contact, campaign.type, suppressedPhones);
      if (!eligibility.email) {
        stats.email.skipped++;
        continue;
      }

      stats.email.recipients++;
      const footer = marketingEmailFooter(contact);
      try {
        const result = await resend.emails.send({
          from: "DPS CRM <appointments@dpstaxpro.com>",
          to: contact.email,
          subject: personalize(subject, contact),
          text: `${personalize(body, contact)}${footer.text}`,
          ...(Object.keys(footer.headers).length ? { headers: footer.headers } : {}),
        });
        if (result?.error) throw new Error(result.error.message || "Resend error");
        stats.email.sent++;
        await sleep(SEND_GAP_MS);
      } catch (e) {
        stats.email.failed++;
        console.error(`Campaign email failed for ${contact.email}:`, e.message || e);
      }
    }
  } else if (wantsEmail) {
    for (const contact of contacts) {
      if (!contact.email) continue;
      const eligibility = campaignEligibility(contact, campaign.type, suppressedPhones);
      if (!eligibility.email) continue;
      stats.email.recipients++;
      stats.email.skipped++;
    }
  }

  if (wantsSms) {
    for (const contact of contacts) {
      if (!contact.phone) continue;
      const eligibility = campaignEligibility(contact, campaign.type, suppressedPhones);
      if (!eligibility.sms) {
        stats.sms.skipped++;
        continue;
      }

      const text = personalize(body, contact);
      if (!text) {
        stats.sms.skipped++;
        continue;
      }

      const outboundText = `${text}${smsSignature()}`;
      stats.sms.recipients++;
      const now = new Date();
      const message = await Message.create({
        userId: DPS_SCOPE,
        contactId: contact._id,
        campaignId: campaign._id,
        toPhone: contact.phone,
        fromPhone: process.env.TWILIO_PHONE_NUMBER || "",
        body: outboundText,
        direction: "outbound",
        status: "queued",
        source: "campaign",
        retryable: true,
        attemptCount: 1,
        maxAttempts: 3,
        lastAttemptAt: now,
      }).catch((e) => {
        console.error("Campaign SMS log failed:", e.message);
        return null;
      });

      if (!message) {
        stats.sms.failed++;
        continue;
      }

      try {
        const sms = await sendSms(contact.phone, outboundText);
        const acceptedStatus = sms?.status || "sent";
        const terminalFailure = ["failed", "undelivered", "canceled"].includes(acceptedStatus);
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
        ).catch((updateError) => {
          console.error("Campaign SMS status update failed:", updateError.message);
        });

        if (terminalFailure) {
          stats.sms.failed++;
        } else {
          stats.sms.sent++;
        }
        await sleep(SEND_GAP_MS);
      } catch (e) {
        if (smsErrorCode(e) === "21610") {
          await recordSmsOptOut(contact.phone, {
            source: "twilio_error",
            keyword: "21610",
          }).catch((suppressionError) => {
            console.error("Campaign SMS suppression update failed:", suppressionError?.message || suppressionError);
          });
        }

        const permanent = isPermanentSmsError(e);
        const shouldRetry =
          !permanent &&
          Number(message.attemptCount || 1) < Number(message.maxAttempts || 3);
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
              lastError: String(e?.message || e).slice(0, 1000),
              lastErrorCode: smsErrorCode(e),
            },
          }
        ).catch((updateError) => {
          console.error("Campaign SMS retry state update failed:", updateError.message);
        });

        if (shouldRetry) stats.sms.retries++;
        else stats.sms.failed++;
        console.error(`Campaign SMS failed for ${contact.phone}:`, e.message || e);
      }
    }
  }

  stats.updatedAt = new Date();
  campaign.sendStats = stats;
  return { stats, ...legacyCounts(stats) };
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
      stats: campaign.sendStats,
    });
  } catch (error) {
    console.error("Send campaign failed:", error);
    return res.status(500).json({ error: "Failed to send campaign." });
  }
}
