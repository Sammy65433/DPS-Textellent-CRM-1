import mongoose from "mongoose";
import User from "../models/User.js";
import InternalMessage from "../models/InternalMessage.js";

const POPULATE = { path: "sender", select: "name firstName lastName" };

function serialize(message) {
  return {
    id: message._id,
    senderId: String(message.sender?._id || message.sender),
    senderName: message.senderName,
    body: message.body,
    readAt: message.readAt,
    createdAt: message.createdAt,
  };
}

// List active staff members the current user can chat with.
export async function listChatStaff(req, res) {
  try {
    const users = await User.find({ active: true })
      .select("name firstName lastName email role")
      .sort({ name: 1 });

    return res.json(
      users.map((u) => ({
        id: u._id,
        name: u.name || `${u.firstName || ""} ${u.lastName || ""}`.trim(),
        email: u.email,
        role: u.role,
      }))
    );
  } catch (error) {
    console.error("Chat staff list failed:", error);
    return res.status(500).json({ message: "Could not load staff." });
  }
}

// Conversation between the current user and :userId, oldest first.
// Marks messages from the other person as read.
export async function getChatConversation(req, res) {
  try {
    const otherId = req.params.userId;
    if (!mongoose.isValidObjectId(otherId)) {
      return res.status(400).json({ message: "Invalid user." });
    }

    const me = String(req.user._id);
    const other = String(otherId);
    if (me === other) {
      return res.status(400).json({ message: "Cannot chat with yourself." });
    }

    const messages = await InternalMessage.find({
      $or: [
        { sender: me, recipient: other },
        { sender: other, recipient: me },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(300)
      .populate(POPULATE);

    await InternalMessage.updateMany(
      { sender: other, recipient: me, readAt: null },
      { readAt: new Date() }
    );

    return res.json(messages.map(serialize));
  } catch (error) {
    console.error("Chat conversation failed:", error);
    return res.status(500).json({ message: "Could not load conversation." });
  }
}

export async function sendChatMessage(req, res) {
  try {
    const { recipientId, body } = req.body || {};
    const text = String(body || "").trim();

    if (!mongoose.isValidObjectId(recipientId)) {
      return res.status(400).json({ message: "Choose a staff member." });
    }
    if (!text) {
      return res.status(400).json({ message: "Message cannot be empty." });
    }
    if (text.length > 2000) {
      return res.status(400).json({ message: "Message is too long." });
    }
    if (String(recipientId) === String(req.user._id)) {
      return res.status(400).json({ message: "Cannot chat with yourself." });
    }

    const recipient = await User.findOne({ _id: recipientId, active: true })
      .select("_id name role");
    if (!recipient) {
      return res.status(404).json({ message: "Staff member not found." });
    }

    const senderName =
      req.user.name ||
      `${req.user.firstName || ""} ${req.user.lastName || ""}`.trim() ||
      req.user.email;

    const message = await InternalMessage.create({
      sender: req.user._id,
      senderName,
      recipient: recipient._id,
      body: text,
    });

    return res.status(201).json(serialize({ ...message.toObject(), sender: req.user }));
  } catch (error) {
    console.error("Chat send failed:", error);
    return res.status(500).json({ message: "Could not send message." });
  }
}

// Unread counts grouped by sender, for badges.
export async function getUnreadCounts(req, res) {
  try {
    const counts = await InternalMessage.aggregate([
      { $match: { recipient: req.user._id, readAt: null } },
      { $group: { _id: "$sender", count: { $sum: 1 } } },
    ]);

    const total = counts.reduce((sum, c) => sum + c.count, 0);
    return res.json({
      total,
      bySender: Object.fromEntries(
        counts.map((c) => [String(c._id), c.count])
      ),
    });
  } catch (error) {
    console.error("Unread counts failed:", error);
    return res.status(500).json({ message: "Could not load unread counts." });
  }
}
