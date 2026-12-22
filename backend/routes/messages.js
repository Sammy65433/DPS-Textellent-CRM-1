import express from "express";
import {
  sendMessage,
  getMessages,
  receiveMessage,
  getMessagesByContact,
  deleteMessage,
  deleteMessagesByContact,
  handleSmsStatusCallback,
} from "../controllers/messagesController.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";
import { validateTwilioSignature } from "../middleware/twilioWebhook.js";
import { getSmsStatusCallbackUrl } from "../services/twilioService.js";

const router = express.Router();

// Twilio posts application/x-www-form-urlencoded payloads, not JSON, and
// cannot use a CRM staff JWT. The signature middleware verifies the request
// really came from Twilio before the controller stores anything.
router.post(
  "/webhook",
  express.urlencoded({ extended: false }),
  validateTwilioSignature,
  receiveMessage
);

router.post(
  "/status-callback",
  express.urlencoded({ extended: false }),
  (req, res, next) => {
    req.twilioWebhookUrl =
      getSmsStatusCallbackUrl() ||
      `${req.protocol}://${req.get("host")}${req.originalUrl}`;
    next();
  },
  validateTwilioSignature,
  handleSmsStatusCallback
);

router.use(requireAuth, requireStaff);

router.post("/send", sendMessage);
router.get("/", getMessages);
router.get("/contact/:contactId", getMessagesByContact);
router.delete("/contact/:contactId", deleteMessagesByContact);
router.delete("/:id", deleteMessage);

export default router;
