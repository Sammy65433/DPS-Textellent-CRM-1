import express from "express";
import {
  listSupportMessages,
  sendSupportMessage,
  sendSupportReply,
} from "../controllers/supportController.js";
import { requireAuth, requireStaff, requireAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use(requireAuth, requireStaff);

router.get("/", listSupportMessages);
router.post("/", sendSupportMessage);
// only an admin account (the developer) can post replies into the thread
router.post("/reply", requireAdmin, sendSupportReply);

export default router;
