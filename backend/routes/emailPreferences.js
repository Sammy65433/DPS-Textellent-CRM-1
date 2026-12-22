import express from "express";
import {
  confirmUnsubscribe,
  unsubscribe,
} from "../controllers/emailPreferencesController.js";

const router = express.Router();

// Public CAN-SPAM opt-out endpoint — no staff auth. POST is the RFC 8058
// one-click target advertised via List-Unsubscribe headers.
router.get("/unsubscribe", confirmUnsubscribe);
router.post(
  "/unsubscribe",
  express.urlencoded({ extended: false }),
  unsubscribe
);

export default router;
