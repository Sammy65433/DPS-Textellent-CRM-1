import mongoose from "mongoose";

const autoResponderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, default: "user123" },
    type: { type: String, enum: ["out_of_office", "after_hours", "birthday", "win_back", "receptionist"], required: true },
    active: { type: Boolean, default: false },
    channels: { type: String, enum: ["sms", "email", "both"], default: "both" },
    // separate messages per channel
    smsMessage: { type: String, trim: true, default: "" },
    emailMessage: { type: String, trim: true, default: "" },
    // legacy single message (kept for backward compat)
    message: { type: String, trim: true, default: "" },
    // out of office: date range
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    // after hours: time window
    startTime: { type: String, trim: true, default: "17:00" },
    endTime: { type: String, trim: true, default: "09:00" },
    weekdays: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] },
    // birthday: send time
    sendTime: { type: String, trim: true, default: "09:00" },
    // win_back: days since last visit before a client counts as inactive
    inactiveDays: { type: Number, default: 365, min: 1, max: 3650 },
    // win_back: let the LLM write a unique message per client instead of
    // sending the same template text to everyone
    aiPersonalize: { type: Boolean, default: false },
  },
  { timestamps: true }
);

autoResponderSchema.index({ userId: 1, type: 1 }, { unique: true });

export default mongoose.model("AutoResponder", autoResponderSchema);
