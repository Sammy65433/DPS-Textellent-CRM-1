import mongoose from "mongoose";
import { GoogleGenerativeAI } from "@google/generative-ai";
import Contact from "../models/Contact.js";
import { dpsFetch } from "../services/dpsFetch.js";
import { logAudit } from "../services/auditLog.js";

const DPS_SCOPE = "user123";
const MAX_DOC_BYTES = 5 * 1024 * 1024;
const MAX_DOCS = 2;
const SUPPORTED_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);
const GEMINI_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-2.0-flash",
];

async function linkedCustomerId(contactId) {
  const contact = await Contact.findOne({
    _id: contactId,
    userId: DPS_SCOPE,
  }).select("+supabaseCustomerId email firstName lastName");

  if (!contact) return { status: 404, message: "Contact not found." };
  if (contact.supabaseCustomerId) return { customerId: contact.supabaseCustomerId, contact };

  const email = String(contact.email || "").trim().toLowerCase();
  if (email) {
    const linkedDuplicate = await Contact.findOne({
      userId: DPS_SCOPE,
      email,
      supabaseCustomerId: { $ne: null },
    }).select("+supabaseCustomerId");
    if (linkedDuplicate?.supabaseCustomerId) {
      return { customerId: linkedDuplicate.supabaseCustomerId, contact, matchedByEmail: true };
    }
  }

  return {
    status: 409,
    message:
      "This contact has no connected client account. Connect an existing DPS client account by email first.",
  };
}

function dpsConnection() {
  const url = process.env.DPS_API_URL?.replace(/\/$/, "");
  const key = process.env.DPS_STAFF_API_KEY;
  return url && key ? { url, key } : null;
}

export async function documentQA(req, res) {
  const { contactId, question, documentId } = req.body ?? {};

  if (!mongoose.isValidObjectId(contactId)) {
    return res.status(400).json({ error: "Invalid contact ID." });
  }
  const q = String(question ?? "").trim();
  if (!q || q.length > 2000) {
    return res.status(400).json({ error: "Enter a question (max 2000 characters)." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: "Document AI is not configured (GEMINI_API_KEY missing)." });
  }

  try {
    const linked = await linkedCustomerId(contactId);
    if (!linked.customerId) {
      return res.status(linked.status).json({ error: linked.message });
    }

    const dps = dpsConnection();
    if (!dps) {
      return res.status(503).json({ error: "DPS document connection is unavailable." });
    }

    const listRes = await dpsFetch(
      `${dps.url}/api/staff/documents/${encodeURIComponent(linked.customerId)}`,
      { headers: { "X-DPS-Staff-Key": dps.key }, timeoutMs: 20000 }
    );
    if (!listRes.ok) {
      return res.status(502).json({ error: "Could not load client documents." });
    }
    const { documents = [] } = await listRes.json().catch(() => ({}));

    // Pick the requested doc, or the newest supported ones.
    let picks = [];
    if (documentId) {
      const match = documents.find((d) => String(d.id) === String(documentId));
      if (match && SUPPORTED_MIMES.has(match.mime_type)) picks = [match];
    } else {
      picks = documents
        .filter((d) => SUPPORTED_MIMES.has(d.mime_type))
        .slice(0, MAX_DOCS);
    }

    if (!picks.length) {
      return res.status(404).json({
        error: "No supported documents found (PDF or image uploads only).",
      });
    }

    // Download document bytes from DPS.
    const parts = [];
    let totalBytes = 0;
    for (const doc of picks) {
      const dl = await dpsFetch(
        `${dps.url}/api/staff/documents/${encodeURIComponent(linked.customerId)}/${encodeURIComponent(doc.id)}/download`,
        { headers: { "X-DPS-Staff-Key": dps.key }, timeoutMs: 30000 }
      );
      if (!dl.ok) {
        console.error(`Document download failed for ${doc.id}:`, dl.status);
        continue;
      }
      const buf = Buffer.from(await dl.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_DOC_BYTES) continue;
      totalBytes += buf.length;
      parts.push({
        inlineData: {
          mimeType: doc.mime_type,
          data: buf.toString("base64"),
        },
      });
    }

    if (!parts.length) {
      return res.status(502).json({ error: "Could not read the selected document(s)." });
    }

    const docNames = picks.map((d) => d.original_name || "document").join('", "');
    const clientName =
      `${linked.contact?.firstName || ""} ${linked.contact?.lastName || ""}`.trim() || "the client";

    const promptText =
      `You are assisting a staff member at DPS Professional Tax Services. ` +
      `The attached file(s) — "${docNames}" — were uploaded by client ${clientName}. ` +
      `Answer the staff member's question using ONLY the content of these documents. ` +
      `If the answer is not in the documents, say so clearly and suggest what to ask the client. ` +
      `Be concise and professional.\n\nQuestion: ${q}`;

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    let answer = null;
    let lastError = null;

    for (const modelName of GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent([
          { text: promptText },
          ...parts,
        ]);
        answer = result.response.text();
        if (answer) break;
      } catch (error) {
        lastError = error;
        console.error(`Gemini ${modelName} document QA failed:`, error.message);
      }
    }

    if (!answer) {
      return res.status(502).json({
        error: `Document AI failed: ${lastError?.message || "no response"}`,
      });
    }

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "ai.document_qa",
      targetType: "contact",
      targetId: contactId,
      details: `"${docNames}" — ${q.slice(0, 120)}`,
    });

    return res.json({ answer, documentsUsed: picks.map((d) => d.original_name || d.id) });
  } catch (error) {
    console.error("Document QA failed:", error);
    return res.status(500).json({ error: "Document Q&A failed." });
  }
}
