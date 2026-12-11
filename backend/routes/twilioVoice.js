import express from "express";
import { validateTwilioSignature } from "../middleware/twilioWebhook.js";

const router = express.Router();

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

// Voice webhook: greet the caller, then forward to the DPS office cell.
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
  (_req, res) => {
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

export default router;
