import mongoose from "mongoose";

const campaignSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        body: {
            type: String,
            trim: true,
            default: "",
        },
        subject: {
            type: String,
            trim: true,
            default: "",
        },
        type: {
            type: String,
            enum: ["sms", "email", "both"],
            default: "sms",
        },
        templateId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Template",
            default: null,
        },
        contactIds: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Contact",
            },
        ],
        status: {
            type: String,
            enum: ["draft", "scheduled", "sending", "sent", "failed"],
            default: "draft",
        },
        scheduledAt: {
            type: Date,
            default: null,
        },
        sentAt: {
            type: Date,
            default: null,
        },
        sendStats: {
            sms: {
                recipients: { type: Number, default: 0, min: 0 },
                sent: { type: Number, default: 0, min: 0 },
                delivered: { type: Number, default: 0, min: 0 },
                failed: { type: Number, default: 0, min: 0 },
                skipped: { type: Number, default: 0, min: 0 },
                retries: { type: Number, default: 0, min: 0 },
            },
            email: {
                recipients: { type: Number, default: 0, min: 0 },
                sent: { type: Number, default: 0, min: 0 },
                delivered: { type: Number, default: 0, min: 0 },
                failed: { type: Number, default: 0, min: 0 },
                skipped: { type: Number, default: 0, min: 0 },
            },
            updatedAt: { type: Date, default: null },
        },
    },
    { timestamps: true }
);

campaignSchema.index({ userId: 1, status: 1, scheduledAt: 1 });

export default mongoose.model("Campaign", campaignSchema);
