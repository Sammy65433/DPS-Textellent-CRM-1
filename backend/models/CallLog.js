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
  },
  { timestamps: true }
);

callLogSchema.index({ userId: 1, callSid: 1 }, { unique: true });
callLogSchema.index({ userId: 1, contactId: 1, createdAt: -1 });

export default mongoose.model("CallLog", callLogSchema);
