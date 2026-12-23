import mongoose from "mongoose";

const contactSchema = new mongoose.Schema(
  {
    // Legacy DPS-only scope. Never accept this from browser input.
    userId: {
      type: String,
      required: true,
      immutable: true,
      default: "user123",
    },
    firstName: { type: String, trim: true, maxlength: 100 },
    lastName: { type: String, trim: true, maxlength: 100 },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{7,15}$/,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    tags: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, default: "", maxlength: 5000 },
    clientNeeds: {
      type: [
        {
          label: { type: String, trim: true, maxlength: 200 },
          done: { type: Boolean, default: false },
          doneDate: { type: String, trim: true, maxlength: 10, default: "" },
          _id: false,
        },
      ],
      default: [],
    },
    smsMarketingConsent: { type: Boolean, default: false },
    smsConsentSource: { type: String, trim: true, default: "", maxlength: 100 },
    smsConsentAt: { type: Date, default: null },
    smsOptedOutAt: { type: Date, default: null },
    emailMarketingConsent: { type: Boolean, default: false },
    emailConsentSource: { type: String, trim: true, default: "", maxlength: 100 },
    emailConsentAt: { type: Date, default: null },
    emailOptedOutAt: { type: Date, default: null },
    customFields: { type: mongoose.Schema.Types.Mixed, default: {} },
    birthday: { type: Date, default: null },
    lastBirthdaySentDate: { type: String, default: null },
    lastWinBackSentDate: { type: String, default: null },
    supabaseCustomerId: {
      type: String,
      default: null,
      select: false,
    },
  },
  { timestamps: true, strict: "throw" }
);

contactSchema.index(
  { supabaseCustomerId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      supabaseCustomerId: { $type: "string" },
    },
  }
);

contactSchema.index({ userId: 1, createdAt: -1 });
contactSchema.index({ userId: 1, email: 1 });
contactSchema.index({ userId: 1, phone: 1 });

export default mongoose.model("Contact", contactSchema);
