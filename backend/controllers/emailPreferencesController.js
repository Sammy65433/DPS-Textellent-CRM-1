import mongoose from "mongoose";
import Contact from "../models/Contact.js";
import { verifyEmailToken } from "../services/emailCompliance.js";
import { logAudit } from "../services/auditLog.js";

const DPS_SCOPE = "user123";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function page(title, inner) {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>body{font-family:Arial,sans-serif;max-width:520px;margin:64px auto;padding:0 16px;color:#1f2937}
h1{font-size:20px}p{color:#4b5563;line-height:1.5}</style></head>
<body>${inner}</body></html>`;
}

function tokenFrom(req) {
  return String(req.query?.token || req.body?.token || "").trim();
}

async function resolveContact(req) {
  const payload = verifyEmailToken(tokenFrom(req));
  if (!payload || !mongoose.isValidObjectId(payload.cid)) return null;

  const contact = await Contact.findOne({
    _id: payload.cid,
    userId: DPS_SCOPE,
  }).lean();
  return contact;
}

// GET shows a confirmation page so link scanners/prefetchers don't unsubscribe
// anyone accidentally. POST performs the opt-out — this is also the RFC 8058
// one-click endpoint used by the List-Unsubscribe header.
export async function confirmUnsubscribe(req, res) {
  const contact = await resolveContact(req).catch(() => null);
  if (!contact) {
    return res
      .status(400)
      .type("html")
      .send(page("Invalid link", "<h1>Invalid unsubscribe link</h1><p>This link is invalid or has expired. Contact DPS Professional Tax Services for help.</p>"));
  }

  const already = Boolean(contact.emailOptedOutAt);
  return res.type("html").send(
    page(
      "Unsubscribe",
      `<h1>Unsubscribe from marketing emails?</h1>
<p>${already
        ? "This email address is already unsubscribed from DPS marketing emails."
        : `Stop receiving marketing emails at <strong>${escapeHtml(contact.email)}</strong>? You'll still receive appointment confirmations and receipts.`}</p>
${already ? "" : `<form method="post" action="/api/email-preferences/unsubscribe">
<input type="hidden" name="token" value="${escapeHtml(tokenFrom(req))}">
<button type="submit" style="background:#0f5c54;color:#fff;border:none;border-radius:8px;padding:10px 20px;font-size:15px;cursor:pointer">Unsubscribe</button>
</form>`}`
    )
  );
}

export async function unsubscribe(req, res) {
  try {
    const contact = await resolveContact(req);
    if (!contact) {
      return res
        .status(400)
        .type("html")
        .send(page("Invalid link", "<h1>Invalid unsubscribe link</h1><p>This link is invalid or has expired. Contact DPS Professional Tax Services for help.</p>"));
    }

    const already = Boolean(contact.emailOptedOutAt);
    if (!already) {
      await Contact.updateOne(
        { _id: contact._id, userId: DPS_SCOPE },
        {
          $set: {
            emailOptedOutAt: new Date(),
            emailMarketingConsent: false,
          },
        }
      );
    }

    logAudit({
      action: "email.opt_out",
      targetType: "contact",
      targetId: contact._id,
      details: already
        ? "unsubscribe link (already opted out)"
        : "unsubscribe link / List-Unsubscribe one-click",
    });

    return res.type("html").send(
      page(
        "Unsubscribed",
        `<h1>You're unsubscribed</h1>
<p>${escapeHtml(contact.email || "This email address")} will no longer receive marketing emails from DPS Professional Tax Services. You'll still receive appointment confirmations and payment receipts.</p>
<p style="font-size:13px">Changed your mind? Contact us at (973) 327-2340 or reply to any DPS email.</p>`
      )
    );
  } catch (error) {
    console.error("Email unsubscribe failed:", error?.message || error);
    return res
      .status(500)
      .type("html")
      .send(page("Something went wrong", "<h1>Something went wrong</h1><p>Please try again later or contact DPS Professional Tax Services.</p>"));
  }
}
