import express from "express";
import {
  listPayments,
  createPayment,
  emailPaymentReceipt,
  deletePayment,
} from "../controllers/paymentsController.js";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use(requireAuth, requireStaff);

router.get("/", listPayments);
router.post("/", createPayment);
router.post("/:id/receipt", emailPaymentReceipt);
router.delete("/:id", deletePayment);

export default router;
