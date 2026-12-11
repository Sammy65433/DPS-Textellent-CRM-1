import twilio from "twilio";

// Twilio signs every webhook request. The signature covers the exact public
// URL Twilio called plus the POST params, so the URL must match what is
// configured on the phone number / messaging service.
export function validateTwilioSignature(req, res, next) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.get("X-Twilio-Signature");

  if (!authToken) {
    return res.status(503).send("Twilio auth token is not configured.");
  }

  if (!signature) {
    return res.status(403).send("Missing Twilio signature.");
  }

  const url =
    req.twilioWebhookUrl ||
    process.env.TWILIO_WEBHOOK_URL ||
    `${req.protocol}://${req.get("host")}${req.originalUrl}`;

  const valid = twilio.validateRequest(
    authToken,
    signature,
    url,
    req.body ?? {}
  );

  if (!valid) {
    console.warn("Rejected Twilio webhook: invalid signature", req.originalUrl);
    return res.status(403).send("Invalid Twilio signature.");
  }

  next();
}
