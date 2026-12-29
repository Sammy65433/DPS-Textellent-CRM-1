import { Resend } from "resend";
import SupportMessage from "../models/SupportMessage.js";

const SCOPE = "user123";
const DEVELOPER_EMAIL = process.env.DEVELOPER_EMAIL || "samuelrjacquet@gmail.com";
const FROM = "DPS CRM <appointments@dpstaxpro.com>";

export async function listSupportMessages(_req, res) {
  try {
    const messages = await SupportMessage.find({ userId: SCOPE })
      .sort({ createdAt: 1 })
      .limit(300)
      .lean();
    return res.json(messages);
  } catch (error) {
    console.error("List support messages error:", error);
    return res.status(500).json({ error: "Failed to load support messages." });
  }
}

async function notifyDeveloper(message) {
  if (!process.env.RESEND_API_KEY) return;
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    await resend.emails.send({
      from: FROM,
      to: DEVELOPER_EMAIL,
      subject: `DPS CRM support: ${message.senderName}`,
      text: [
        `New support message from ${message.senderName} <${message.senderEmail || "no email"}>`,
        message.page ? `Page: ${message.page}` : null,
        `Time: ${message.createdAt?.toISOString?.() || new Date().toISOString()}`,
        "",
        message.text,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  } catch (error) {
    // never fail the user's send because the notification email failed
    console.error("Developer support notification failed:", error.message || error);
  }
}

export async function sendSupportMessage(req, res) {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "Message text is required." });
  try {
    const message = await SupportMessage.create({
      userId: SCOPE,
      senderId: req.user._id,
      senderName: req.user.name || req.user.email || "Staff",
      senderEmail: req.user.email || "",
      fromStaff: true,
      text: text.slice(0, 2000),
      page: String(req.body?.page ?? "").slice(0, 200),
    });
    notifyDeveloper(message);
    return res.status(201).json(message);
  } catch (error) {
    console.error("Send support message error:", error);
    return res.status(500).json({ error: "Failed to send message." });
  }
}

export async function sendSupportReply(req, res) {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "Message text is required." });
  try {
    const message = await SupportMessage.create({
      userId: SCOPE,
      senderId: req.user._id,
      senderName: req.user.name || "Developer",
      senderEmail: req.user.email || "",
      fromStaff: false,
      text: text.slice(0, 2000),
      page: "",
    });
    return res.status(201).json(message);
  } catch (error) {
    console.error("Send support reply error:", error);
    return res.status(500).json({ error: "Failed to send reply." });
  }
}
