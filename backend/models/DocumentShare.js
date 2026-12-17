import mongoose from "mongoose";

/* Secure, expiring download links for documents staff send to clients.
 * Only the SHA-256 hash of the token is stored; the raw token lives only in
 * the URL sent to the recipient.
 */
const SHARE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const documentShareSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
      immutable: true,
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Contact",
      required: true,
      index: true,
    },
    mediaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Media",
      required: true,
    },
    recipientEmail: { type: String, lowercase: true, trim: true, maxlength: 254 },
    recipientPhone: { type: String, trim: true, maxlength: 30 },
    channel: {
      type: String,
      enum: ["email", "link", "sms", "both"],
      required: true,
    },
    note: { type: String, maxlength: 500, default: "" },
    downloadCount: { type: Number, default: 0 },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" }
);

documentShareSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const DOCUMENT_SHARE_LIFETIME_MS = SHARE_LIFETIME_MS;

export default mongoose.model("DocumentShare", documentShareSchema);
