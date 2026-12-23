import express from "express";
import {
  listChatStaff,
  getChatConversation,
  sendChatMessage,
  getUnreadCounts,
} from "../controllers/internalChatController.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(requireAuth, requireStaff);

router.get("/staff", listChatStaff);
router.get("/unread", getUnreadCounts);
router.get("/conversation/:userId", getChatConversation);
router.post("/messages", sendChatMessage);

export default router;
