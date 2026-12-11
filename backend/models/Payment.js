import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, default: "user123" },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Contact",
      required: true,
    },
    amount: { type: Number, required: true, min: 0.01 },
    method: {
      type: String,
      enum: ["venmo", "cash_app", "zelle", "apple_pay", "cash", "check", "other"],
      default: "other",
    },
    paidAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, default: "", maxlength: 500 },
    receiptNumber: { type: String, required: true },
    receiptEmailedAt: { type: Date, default: null },
    receiptTextedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ userId: 1, contactId: 1 });
paymentSchema.index({ receiptNumber: 1 }, { unique: true });

export default mongoose.model("Payment", paymentSchema);
