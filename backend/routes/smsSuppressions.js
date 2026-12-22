import express from "express";
import {
  createSmsSuppression,
  deleteSmsSuppression,
  exportSmsSuppressions,
  listSmsSuppressions,
} from "../controllers/smsSuppressionsController.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(requireAuth, requireStaff);

router.get("/", listSmsSuppressions);
router.get("/export", exportSmsSuppressions);
router.post("/", createSmsSuppression);
router.delete("/:id", deleteSmsSuppression);

export default router;
