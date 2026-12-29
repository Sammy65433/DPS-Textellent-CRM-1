import mongoose from "mongoose";

// Inbound calls forwarded by the Twilio voice webhook. Outbound dialing is not
// implemented, so direction is always "inbound" for now.
const callLogSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      default: "user123",
    },
    callSid: {
      type: String,
      required: true,
      trim: true,
    },
    direction: {
      type: String,
      enum: ["inbound", "outbound"],
      default: "inbound",
    },
    fromPhone: { type: String, trim: true, default: "" },
    toPhone: { type: String, trim: true, default: "" },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Contact",
      default: null,
    },
    status: {
      type: String,
      trim: true,
      default: "initiated",
    },
    durationSec: { type: Number, default: null },
    // Populated by the Vapi voice-agent webhook (end-of-call-report).
    summary: { type: String, trim: true, default: "", maxlength: 4000 },
    transcript: { type: String, trim: true, default: "", maxlength: 20000 },
    message: { type: String, trim: true, default: "", maxlength: 2000 },
    outcome: {
      type: String,
      trim: true,
      default: "",
      maxlength: 50,
    },
    priority: { type: Boolean, default: false },
  },
  { timestamps: true }
);

callLogSchema.index({ userId: 1, callSid: 1 }, { unique: true });
callLogSchema.index({ userId: 1, contactId: 1, createdAt: -1 });

export default mongoose.model("CallLog", callLogSchema);
