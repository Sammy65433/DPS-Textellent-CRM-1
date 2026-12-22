import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            required: true,
        },
        contactId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Contact",
            default: null,
        },
        campaignId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Campaign",
            default: null,
        },
        source: {
            type: String,
            trim: true,
            default: "manual",
            maxlength: 50,
        },
        toPhone: {
            type: String,
            required: true,
            trim: true,
        },
        fromPhone: {
            type: String,
            trim: true,
        },
        body: {
            type: String,
            required: true,
            trim: true,
        },
        direction: {
            type: String,
            enum: ["outbound", "inbound"],
            required: true,
        },
        status: {
            type: String,
            default: "queued",
        },
        twilioSid: {
            type: String,
            default: null,
        },
        mediaIds: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Media" }],
            default: [],
        },
        mediaUrls: {
            type: [String],
            default: [],
        },
        retryable: { type: Boolean, default: false },
        attemptCount: { type: Number, default: 0, min: 0 },
        maxAttempts: { type: Number, default: 1, min: 1, max: 10 },
        nextRetryAt: { type: Date, default: null },
        lastAttemptAt: { type: Date, default: null },
        retryClaimedAt: { type: Date, default: null },
        lastError: { type: String, trim: true, default: "", maxlength: 1000 },
        lastErrorCode: { type: String, trim: true, default: "", maxlength: 50 },
        deliveredAt: { type: Date, default: null },
        failedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

messageSchema.index({ userId: 1, contactId: 1, createdAt: -1 });
messageSchema.index({ userId: 1, createdAt: -1 });
messageSchema.index({ campaignId: 1, createdAt: 1 });
messageSchema.index({ twilioSid: 1 }, { unique: true, partialFilterExpression: { twilioSid: { $type: "string" } } });
messageSchema.index({ direction: 1, status: 1, nextRetryAt: 1 });

export default mongoose.model("Message", messageSchema);
