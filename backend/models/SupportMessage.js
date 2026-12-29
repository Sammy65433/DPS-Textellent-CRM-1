import mongoose from "mongoose";

const supportMessageSchema = new mongoose.Schema(
  {
    // single-tenant scope, same convention as AutoResponder
    userId: { type: String, required: true, default: "user123" },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senderName: { type: String, required: true, trim: true, maxlength: 120 },
    senderEmail: { type: String, trim: true, default: "" },
    // true = message from CRM staff; false = reply from the developer
    fromStaff: { type: Boolean, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    // current page the staff member was on when they sent it (context for dev)
    page: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

supportMessageSchema.index({ userId: 1, createdAt: 1 });

export default mongoose.model("SupportMessage", supportMessageSchema);
