import express from "express";
import {
  createSmsSuppression,
  deleteSmsSuppression,
  listSmsSuppressions,
} from "../controllers/smsSuppressionsController.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(requireAuth, requireStaff);

router.get("/", listSmsSuppressions);
router.post("/", createSmsSuppression);
router.delete("/:id", deleteSmsSuppression);

export default router;
