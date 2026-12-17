import crypto from "node:crypto";
import { Router } from "express";

import DocumentShare from "../models/DocumentShare.js";
import Media from "../models/Media.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();

/* Public document download for client share links. The unguessable token in
 * the URL is the credential; only its SHA-256 hash is stored. Links expire
 * after 7 days via the DocumentShare TTL index. */
const shareLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many requests. Try again later.",
});

router.get("/:token", shareLimiter, async (req, res) => {
  const token = String(req.params.token || "");

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(404).json({ message: "This document link is invalid." });
  }

  try {
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const share = await DocumentShare.findOne({
      tokenHash,
      expiresAt: { $gt: new Date() },
    }).select("+tokenHash");

    if (!share) {
      return res
        .status(404)
        .json({ message: "This document link is invalid or has expired." });
    }

    const media = await Media.findOne({
      _id: share.mediaId,
      userId: "user123",
    });

    if (!media) {
      return res.status(404).json({ message: "Document not found." });
    }

    await DocumentShare.updateOne(
      { _id: share._id },
      { $inc: { downloadCount: 1 } }
    ).catch(() => {});

    const safeName = String(media.filename || "document").replace(
      /[^\w.\- ()]/g,
      "_"
    );

    res.set({
      "Content-Type": media.mimeType || "application/octet-stream",
      "Content-Length": String(media.size),
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });

    return res.send(media.data);
  } catch (error) {
    console.error("Shared document download failed:", error);
    return res.status(500).json({ message: "Could not load the document." });
  }
});

export default router;
