import mongoose from "mongoose";

const appointmentAlertSchema = new mongoose.Schema(
  {
    appointmentKey: { type: String, required: true, trim: true },
    kind: {
      type: String,
      required: true,
      enum: ["30m", "5m", "manual", "client-reminder"],
    },
    appointmentId: { type: String, default: null },
    preparer: { type: String, default: "", trim: true },
    toPhone: { type: String, default: "", trim: true },
    message: { type: String, default: "", trim: true, maxlength: 500 },
    status: {
      type: String,
      required: true,
      enum: ["sent", "failed", "skipped"],
    },
    error: { type: String, default: "", trim: true, maxlength: 500 },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

appointmentAlertSchema.index({ appointmentKey: 1, kind: 1, createdAt: -1 });

export default mongoose.model("AppointmentAlert", appointmentAlertSchema);
