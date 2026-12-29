import express from "express";
import mongoose from "mongoose";
import CallLog from "../models/CallLog.js";
import Contact from "../models/Contact.js";
import { validateTwilioSignature } from "../middleware/twilioWebhook.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";

const router = express.Router();
const DPS_SCOPE = "user123";

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const DEFAULT_GREETING =
  "Thank you for calling DPS Professional Tax Services. Please hold while we connect you to our office.";

// Contacts store digits only; Twilio sends E.164. Match on the full digit
// string or the last 10 digits (US numbers stored without country code).
async function findContactByPhone(fromDigits) {
  const candidates = [...new Set([fromDigits, fromDigits.slice(-10)])].filter(
    (p) => /^\d{7,15}$/.test(p)
  );
  if (!candidates.length) return null;
  return Contact.findOne({
    userId: DPS_SCOPE,
    phone: { $in: candidates },
  }).lean();
}

async function recordCallStart(params) {
  const callSid = String(params.CallSid || "").trim();
  if (!callSid) return;

  const from = String(params.From || "").replace(/\D/g, "");
  const to = String(params.To || "").replace(/\D/g, "");
  const contact = await findContactByPhone(from).catch(() => null);

  await CallLog.findOneAndUpdate(
    { userId: DPS_SCOPE, callSid },
    {
      $set: {
        direction: "inbound",
        fromPhone: from,
        toPhone: to,
        contactId: contact?._id ?? null,
        status: String(params.CallStatus || "initiated"),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).catch((error) => {
    console.error("Call log write failed:", error?.message || error);
  });
}

// Voice webhook: log the call against a contact, greet the caller, then
// forward to the DPS office cell.
// Configure the phone number's "A CALL COMES IN" webhook (HTTP POST) to
// https://<backend>/api/twilio/voice
router.post(
  "/voice",
  express.urlencoded({ extended: false }),
  (req, res, next) => {
    // Voice webhooks may live on a different public URL than the SMS one.
    req.twilioWebhookUrl = process.env.TWILIO_VOICE_WEBHOOK_URL || undefined;
    next();
  },
  validateTwilioSignature,
  async (req, res) => {
    await recordCallStart(req.body ?? {});

    const forwardTo = (process.env.DPS_VOICE_FORWARD_TO || "").trim();
    const greeting = (process.env.DPS_VOICE_GREETING || "").trim() || DEFAULT_GREETING;

    const say = `<Say voice="alice">${escapeXml(greeting)}</Say>`;
    const action = forwardTo
      ? `<Dial>${escapeXml(forwardTo)}</Dial>`
      : "<Hangup/>";

    return res
      .type("text/xml")
      .send(`<?xml version="1.0" encoding="UTF-8"?><Response>${say}${action}</Response>`);
  }
);

// Call status callback: configure the phone number's "Call status changes"
// webhook (HTTP POST) to https://<backend>/api/twilio/voice/status so the CRM
// records completed/failed/no-answer and talk duration per call.
router.post(
  "/voice/status",
  express.urlencoded({ extended: false }),
  (req, res, next) => {
    req.twilioWebhookUrl =
      process.env.TWILIO_VOICE_STATUS_CALLBACK_URL || undefined;
    next();
  },
  validateTwilioSignature,
  async (req, res) => {
    const params = req.body ?? {};
    const callSid = String(params.CallSid || "").trim();
    if (callSid) {
      const duration = Number(params.CallDuration);
      await CallLog.updateOne(
        { userId: DPS_SCOPE, callSid },
        {
          $set: {
            status: String(params.CallStatus || "").trim() || "unknown",
            ...(Number.isFinite(duration) ? { durationSec: duration } : {}),
          },
        }
      ).catch((error) => {
        console.error("Call status update failed:", error?.message || error);
      });
    }
    return res.status(204).end();
  }
);

// Staff-only: recent call log, optionally filtered to one contact.
router.get("/calls", requireAuth, requireStaff, async (req, res) => {
  try {
    const filter = { userId: DPS_SCOPE };
    const contactId = String(req.query?.contactId || "").trim();
    if (contactId) {
      if (!mongoose.isValidObjectId(contactId)) {
        return res.status(400).json({ error: "Invalid contact ID." });
      }
      filter.contactId = contactId;
    }

    const calls = await CallLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("contactId", "firstName lastName phone email")
      .lean();
    return res.json(calls);
  } catch (error) {
    console.error("List calls failed:", error);
    return res.status(500).json({ error: "Failed to fetch calls." });
  }
});

export default router;
