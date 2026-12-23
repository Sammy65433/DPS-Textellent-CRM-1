import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { Resend } from "resend";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";
import Contact from "../models/Contact.js";
import DocumentAccessLog from "../models/DocumentAccessLog.js";
import DocumentShare from "../models/DocumentShare.js";
import EmailMessage from "../models/EmailMessage.js";
import Media from "../models/Media.js";
import { logAudit } from "../services/auditLog.js";
import { COMPANY_INFO } from "../services/placeholders.js";

const router = Router();
const CONTACT_SCOPE = "user123";
const MAX_BYTES = 5 * 1024 * 1024;
const DOCUMENT_ID_PATTERN = /^[a-f0-9]{24}$/i;

async function linkedCustomerId(contactId) {
  const contact = await Contact.findOne({
    _id: contactId,
    userId: CONTACT_SCOPE,
  }).select("+supabaseCustomerId");

  if (!contact) return { status: 404, message: "Contact not found." };

  if (contact.supabaseCustomerId) {
    return { customerId: contact.supabaseCustomerId };
  }

  // Duplicate CRM contacts can represent the same DPS client. Reuse an
  // already-verified client link only when the email matches exactly and the
  // contact is in the same DPS-only scope. This avoids a misleading 409 on the
  // duplicate row without weakening staff or customer authorization.
  const email = String(contact.email || "").trim().toLowerCase();
  if (email) {
    const linkedDuplicate = await Contact.findOne({
      userId: CONTACT_SCOPE,
      email,
      supabaseCustomerId: { $ne: null },
    }).select("+supabaseCustomerId");

    if (linkedDuplicate?.supabaseCustomerId) {
      return {
        customerId: linkedDuplicate.supabaseCustomerId,
        linkedContactId: String(linkedDuplicate._id),
        matchedByEmail: true,
      };
    }
  }

  return {
    status: 409,
    message: "This contact has no connected client account. Connect an existing DPS client account by email to view documents.",
  };
}

function dpsConnection() {
  const url = process.env.DPS_API_URL?.replace(/\/$/, "");
  const key = process.env.DPS_STAFF_API_KEY;
  return url && key ? { url, key } : null;
}

async function recordDownloadAttempt(
  req,
  contactId,
  documentId,
  outcome,
  statusCode
) {
  try {
    await DocumentAccessLog.create({
      staffUserId: req.user._id,
      contactId: mongoose.isValidObjectId(contactId) ? contactId : undefined,
      documentId: String(documentId || "invalid").slice(0, 100),
      outcome,
      statusCode,
    });
    return true;
  } catch (error) {
    console.error("Document access audit write failed:", error);
    return false;
  }
}

router.use(requireAuth, requireStaff);

router.post("/contacts/:contactId/link-client", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.contactId)) {
    return res.status(400).json({ message: "Invalid contact ID." });
  }

  const connection = dpsConnection();

  if (!connection) {
    return res.status(503).json({ message: "DPS connection is not configured." });
  }

  try {
    const contact = await Contact.findOne({
      _id: req.params.contactId,
      userId: CONTACT_SCOPE,
    }).select("+supabaseCustomerId");

    if (!contact) {
      return res.status(404).json({ message: "Contact not found." });
    }

    if (contact.supabaseCustomerId) {
      return res.status(409).json({
        message: "Contact already linked to a client account.",
      });
    }

    const email = String(contact.email || "").trim().toLowerCase();

    if (!email) {
      return res.status(400).json({
        message: "Contact needs an email address first.",
      });
    }

    const upstream = await fetch(
      `${connection.url}/api/customer/by-email?email=${encodeURIComponent(email)}`,
      {
        headers: { "X-DPS-Staff-Key": connection.key },
        signal: AbortSignal.timeout(15000),
      }
    );

    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      return res.status(404).json({
        message:
          data.error ||
          "No client account found for this email. Ask the client to sign up first.",
      });
    }

    const updated = await Contact.findOneAndUpdate(
      { _id: req.params.contactId, userId: CONTACT_SCOPE, supabaseCustomerId: null },
      { $set: { supabaseCustomerId: String(data.customer.id) } },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ message: "Contact already linked to a client account." });
    }

    return res.json({
      message: "Client account connected to this contact.",
      customerId: data.customer.id,
    });
  } catch (error) {
    console.error("Link client account failed:", error);
    return res.status(502).json({
      message: "Could not connect the client account.",
    });
  }
});

router.get("/contacts/:contactId/documents", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.contactId)) {
    return res.status(400).json({ message: "Invalid contact ID." });
  }

  try {
    const linked = await linkedCustomerId(req.params.contactId);

    if (!linked.customerId) {
      return res.status(linked.status).json({ message: linked.message });
    }

    const dps = dpsConnection();

    if (!dps) {
      return res.status(503).json({
        message: "DPS document connection is unavailable.",
      });
    }

    const upstream = await fetch(
      `${dps.url}/api/staff/documents/${encodeURIComponent(linked.customerId)}`,
      {
        headers: { "X-DPS-Staff-Key": dps.key },
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!upstream.ok) {
      console.error("DPS document metadata upstream status:", upstream.status);
      return res.status(502).json({
        message: "Could not load document metadata.",
      });
    }

    const data = await upstream.json();
    res.set("Cache-Control", "no-store");

    return res.json({
      documents: Array.isArray(data.documents) ? data.documents : [],
      linkedByEmail: Boolean(linked.matchedByEmail),
    });
  } catch (error) {
    console.error("CRM document metadata request failed:", error);
    return res.status(502).json({
      message: "DPS document service unavailable.",
    });
  }
});

router.get(
  "/contacts/:contactId/documents/:documentId/download",
  async (req, res) => {
    const { contactId, documentId } = req.params;

    async function respondWithAudit(status, message, outcome = "failed") {
      await recordDownloadAttempt(
        req,
        contactId,
        documentId,
        outcome,
        status
      );
      return res.status(status).json({ message });
    }

    if (
      !mongoose.isValidObjectId(contactId) ||
      !DOCUMENT_ID_PATTERN.test(documentId)
    ) {
      return respondWithAudit(400, "Invalid document request.", "denied");
    }

    try {
      const linked = await linkedCustomerId(contactId);

      if (!linked.customerId) {
        return respondWithAudit(
          linked.status,
          linked.message,
          "denied"
        );
      }

      const dps = dpsConnection();

      if (!dps) {
        return respondWithAudit(
          503,
          "DPS document connection is unavailable."
        );
      }

      const upstream = await fetch(
        `${dps.url}/api/staff/documents/${encodeURIComponent(linked.customerId)}/${encodeURIComponent(documentId)}/download`,
        {
          headers: { "X-DPS-Staff-Key": dps.key },
          signal: AbortSignal.timeout(30000),
        }
      );

      if (!upstream.ok) {
        console.error("DPS document download upstream status:", upstream.status);

        const messages = {
          404: "Document not found.",
          413: "Document is too large to download.",
        };
        const status = messages[upstream.status] ? upstream.status : 502;

        return respondWithAudit(
          status,
          messages[upstream.status] || "Could not download document.",
          upstream.status === 404 ? "denied" : "failed"
        );
      }

      const lengthHeader = upstream.headers.get("content-length");
      const declaredLength =
        lengthHeader === null ? null : Number(lengthHeader);

      if (
        declaredLength !== null &&
        (!Number.isFinite(declaredLength) ||
          declaredLength < 0 ||
          declaredLength > MAX_BYTES)
      ) {
        await upstream.body?.cancel();
        return respondWithAudit(413, "Document is too large.");
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());

      if (buffer.length > MAX_BYTES) {
        return respondWithAudit(413, "Document is too large.");
      }

      // Fail closed: never send the file if the successful access
      // cannot be recorded.
      const audited = await recordDownloadAttempt(
        req,
        contactId,
        documentId,
        "allowed",
        200
      );

      if (!audited) {
        return res.status(503).json({
          message: "Document audit unavailable. Download blocked.",
        });
      }

      res.set({
        "Content-Type": "application/octet-stream",
        "Content-Length": String(buffer.length),
        "Content-Disposition":
          upstream.headers.get("content-disposition") ||
          'attachment; filename="document"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });

      return res.send(buffer);
    } catch (error) {
      console.error("CRM document download request failed:", error);
      return respondWithAudit(
        502,
        "DPS document service unavailable."
      );
    }
  }
);

/* Staff sends a Media Library file to a client by email only: either with the
 * file attached ("email") or as a secure expiring download link ("link" — the
 * portal-style option). The raw share token is only ever placed in the
 * outbound email; MongoDB stores its SHA-256 hash. */
router.post("/contacts/:contactId/send-document", async (req, res) => {
  const { contactId } = req.params;
  const { mediaId, channel, note } = req.body ?? {};

  if (!mongoose.isValidObjectId(contactId)) {
    return res.status(400).json({ message: "Invalid contact ID." });
  }

  if (!["email", "link"].includes(channel)) {
    return res.status(400).json({ message: "Choose email attachment or portal link." });
  }

  if (!mongoose.isValidObjectId(mediaId)) {
    return res.status(400).json({ message: "Choose a document to send." });
  }

  try {
    const contact = await Contact.findOne({
      _id: contactId,
      userId: CONTACT_SCOPE,
    });

    if (!contact) {
      return res.status(404).json({ message: "Contact not found." });
    }

    const media = await Media.findOne({
      _id: mediaId,
      userId: CONTACT_SCOPE,
    });

    if (!media) {
      return res.status(404).json({ message: "Document not found in the media library." });
    }

    const recipientEmail = String(contact.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(400).json({ message: "Contact has no valid email address." });
    }
    if (!process.env.RESEND_API_KEY) {
      return res.status(503).json({ message: "Email service is not configured." });
    }

    const cleanNote = String(note || "").trim().slice(0, 500);
    const firstName = String(contact.firstName || "").trim() || "there";
    const results = { shareUrl: null };
    let shareUrl = null;

    if (channel === "link") {
      const token = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

      await DocumentShare.create({
        tokenHash,
        contactId: contact._id,
        mediaId: media._id,
        recipientEmail,
        channel,
        note: cleanNote,
        createdBy: req.user._id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      const baseUrl = (
        process.env.PUBLIC_API_URL ||
        `${req.protocol}://${req.get("host")}`
      ).replace(/\/$/, "");
      shareUrl = `${baseUrl}/api/shared-documents/${token}`;
      results.shareUrl = shareUrl;
    }

    const subject = `Document from DPS Professional Tax Services: ${media.filename}`;
    const text = [
      `Hi ${firstName},`,
      "",
      cleanNote ||
        (channel === "link"
          ? `DPS Professional Tax Services sent you "${media.filename}".`
          : `Please find attached "${media.filename}" from DPS Professional Tax Services.`),
      ...(channel === "link"
        ? ["", `Download it here (link expires in 7 days): ${shareUrl}`]
        : []),
      "",
      "If you have any questions, just reply to this email.",
      "",
      `— ${COMPANY_INFO.companyName}`,
      COMPANY_INFO.companyAddress,
      COMPANY_INFO.companyPhone,
    ].join("\n");

    const resend = new Resend(process.env.RESEND_API_KEY);
    const sent = await resend.emails.send({
      from: "DPS CRM <appointments@dpstaxpro.com>",
      to: recipientEmail,
      subject,
      text,
      attachments:
        channel === "email"
          ? [
              {
                filename: media.filename,
                content: media.data.toString("base64"),
                contentType: media.mimeType || undefined,
              },
            ]
          : undefined,
    });

    if (sent.error) {
      console.error("Resend document email failed:", sent.error);
      return res.status(502).json({ message: "Could not send the email." });
    }

    await EmailMessage.create({
      userId: CONTACT_SCOPE,
      contactId: contact._id,
      toEmail: recipientEmail,
      subject,
      body: text,
      status: "sent",
      resendId: sent.data?.id || null,
    });

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "document.send",
      targetType: "contact",
      targetId: contactId,
      details: `"${media.filename}" via ${channel === "link" ? "portal link" : "email attachment"}`,
    });

    return res.json({
      message:
        channel === "link"
          ? "Document link emailed to the client."
          : "Document emailed to the client with the file attached.",
      ...results,
    });
  } catch (error) {
    console.error("Send document failed:", error);
    return res.status(500).json({ message: "Could not send the document." });
  }
});

export default router;
