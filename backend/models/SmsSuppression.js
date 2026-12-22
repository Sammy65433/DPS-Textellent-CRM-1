import mongoose from "mongoose";

const smsSuppressionSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      default: "user123",
    },
    // Normalized digits including country code when known (no leading +).
    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{7,15}$/,
    },
    // Last 10 digits make US lookups tolerant of missing country codes.
    phoneKey: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{7,15}$/,
    },
    source: {
      type: String,
      trim: true,
      default: "twilio_keyword",
      maxlength: 50,
    },
    keyword: {
      type: String,
      trim: true,
      default: "",
      maxlength: 50,
    },
    optedOutAt: {
      type: Date,
      default: Date.now,
    },
    optedInAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

smsSuppressionSchema.index({ userId: 1, phone: 1 }, { unique: true });
smsSuppressionSchema.index({ userId: 1, phoneKey: 1 });

export default mongoose.model("SmsSuppression", smsSuppressionSchema);
