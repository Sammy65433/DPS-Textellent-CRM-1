import mongoose from "mongoose";
import { Resend } from "resend";
import Payment from "../models/Payment.js";
import Contact from "../models/Contact.js";
import EmailMessage from "../models/EmailMessage.js";
import { withTextOnlyNotice } from "../services/twilioService.js";
import { sendTrackedSms } from "../services/trackedSms.js";
import { isSmsSuppressed } from "../services/smsSuppression.js";
import { logAudit } from "../services/auditLog.js";

const DPS_SCOPE = "user123";

export const PAYMENT_METHODS = {
  venmo: "Venmo (@DPSTax)",
  cash_app: "Cash App ($DPSTAX1811)",
  zelle: "Zelle (862-766-1725)",
  apple_pay: "Apple Pay (862-766-1725)",
  cash: "Cash",
  check: "Check",
  other: "Other",
};

const COMPANY_INFO = {
  companyName: "DPS Professional Tax Services",
  companyPhone: "(973) 327-2340",
  companyEmail: "info@DPStaxpro.com",
  companyAddress: "1811 Springfield Ave, Maplewood, NJ 07040",
  companyWebsite: "https://www.dpstaxpro.com",
};

function receiptNumber() {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RCP-${stamp}-${rand}`;
}

function formatMoney(amount) {
  return `$${Number(amount).toFixed(2)}`;
}

function formatDate(value) {
  const d = value ? new Date(value) : new Date();
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });
}

function contactName(contact) {
  return `${contact?.firstName || ""} ${contact?.lastName || ""}`.trim() || "Valued Client";
}

function buildReceiptEmail(payment, contact) {
  const method = PAYMENT_METHODS[payment.method] || payment.method;
  return {
    subject: `Payment Receipt ${payment.receiptNumber} — DPS Professional Tax Services`,
    text: [
      `Hi ${contactName(contact)},`,
      ``,
      `Thank you for your payment. Here is your receipt:`,
      ``,
      `Receipt #: ${payment.receiptNumber}`,
      `Date: ${formatDate(payment.paidAt)}`,
      `Amount: ${formatMoney(payment.amount)}`,
      `Method: ${method}`,
      payment.note ? `Note: ${payment.note}` : null,
      ``,
      `If you have any questions about this receipt, reply to this email or call ${COMPANY_INFO.companyPhone}.`,
      ``,
      `Thank you,`,
      COMPANY_INFO.companyName,
      COMPANY_INFO.companyAddress,
      COMPANY_INFO.companyPhone,
      COMPANY_INFO.companyWebsite,
    ]
      .filter((line) => line !== null)
      .join("\n"),
  };
}

function buildReceiptSms(payment, contact) {
  return `DPS receipt ${payment.receiptNumber}: ${formatMoney(payment.amount)} paid via ${PAYMENT_METHODS[payment.method] || payment.method} on ${formatDate(payment.paidAt)}. Thank you, ${contactName(contact)}! Questions? Call ${COMPANY_INFO.companyPhone}.`;
}

async function sendReceiptEmail(payment, contact) {
  if (!process.env.RESEND_API_KEY) {
    return { ok: false, reason: "no RESEND_API_KEY" };
  }
  const email = String(contact.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, reason: "contact has no valid email" };
  }

  const { subject, text } = buildReceiptEmail(payment, contact);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const result = await resend.emails.send({
    from: "DPS CRM <appointments@dpstaxpro.com>",
    to: email,
    subject,
    text,
  });

  if (result.error) {
    return { ok: false, reason: result.error.message || "send failed" };
  }

  await EmailMessage.create({
    userId: DPS_SCOPE,
    contactId: contact._id,
    toEmail: email,
    subject,
    body: text,
    status: "sent",
    resendId: result.data?.id || null,
  });

  return { ok: true };
}

async function sendReceiptSms(payment, contact) {
  if (!contact.phone) {
    return { ok: false, reason: "contact has no phone" };
  }
  if (contact.smsOptedOutAt || (await isSmsSuppressed(contact.phone))) {
    return { ok: false, reason: "contact opted out of SMS" };
  }

  const body = withTextOnlyNotice(buildReceiptSms(payment, contact));
  const result = await sendTrackedSms({
    toPhone: contact.phone,
    body,
    contactId: contact._id,
    source: "payment_receipt",
    retryable: false,
  });

  return result.ok ? { ok: true } : { ok: false, reason: result.error?.message || "send failed" };
}

async function deliverReceipt(payment, contact, channels) {
  const results = {};
  if (channels.includes("email")) {
    try {
      results.email = await sendReceiptEmail(payment, contact);
    } catch (error) {
      results.email = { ok: false, reason: error?.message || "error" };
    }
  }
  if (channels.includes("sms")) {
    try {
      results.sms = await sendReceiptSms(payment, contact);
    } catch (error) {
      results.sms = { ok: false, reason: error?.message || "error" };
    }
  }
  return results;
}

function receiptChannels(value) {
  if (value === "both") return ["email", "sms"];
  if (value === "email" || value === "sms") return [value];
  return [];
}

export async function listPayments(_req, res) {
  try {
    const payments = await Payment.find({ userId: DPS_SCOPE })
      .sort({ paidAt: -1 })
      .populate("contactId");
    return res.json(payments);
  } catch (error) {
    console.error("List payments error:", error);
    return res.status(500).json({ error: "Failed to fetch payments." });
  }
}

export async function createPayment(req, res) {
  const { contactId, amount, method, paidAt, note, sendReceipt } = req.body ?? {};

  if (!mongoose.isValidObjectId(contactId)) {
    return res.status(400).json({ error: "Choose a valid contact." });
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 1000000) {
    return res.status(400).json({ error: "Enter a valid payment amount." });
  }

  if (!PAYMENT_METHODS[method]) {
    return res.status(400).json({ error: "Choose a valid payment method." });
  }

  const channels = receiptChannels(sendReceipt);

  try {
    const contact = await Contact.findOne({ _id: contactId, userId: DPS_SCOPE });
    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    const payment = await Payment.create({
      userId: DPS_SCOPE,
      contactId: contact._id,
      amount: parsedAmount,
      method,
      paidAt: paidAt ? new Date(paidAt) : new Date(),
      note: String(note ?? "").trim(),
      receiptNumber: receiptNumber(),
    });

    let delivery = { email: null, sms: null };
    if (channels.length > 0) {
      delivery = await deliverReceipt(payment, contact, channels);
      if (delivery.email?.ok) payment.receiptEmailedAt = new Date();
      if (delivery.sms?.ok) payment.receiptTextedAt = new Date();
      await payment.save();
    }

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "payment.create",
      targetType: "contact",
      targetId: contactId,
      details: `${formatMoney(parsedAmount)} via ${method} (${payment.receiptNumber})`,
    });

    return res.status(201).json({ payment, delivery });
  } catch (error) {
    console.error("Create payment error:", error);
    return res.status(500).json({ error: "Failed to record payment." });
  }
}

export async function emailPaymentReceipt(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid payment ID." });
  }

  try {
    const payment = await Payment.findOne({ _id: req.params.id, userId: DPS_SCOPE });
    if (!payment) return res.status(404).json({ error: "Payment not found." });

    const contact = await Contact.findById(payment.contactId);
    if (!contact) return res.status(404).json({ error: "Contact not found." });

    const channels = receiptChannels(req.body?.channel);
    if (channels.length === 0) {
      return res.status(400).json({ error: "Choose email, sms, or both." });
    }

    const delivery = await deliverReceipt(payment, contact, channels);
    const now = new Date();
    if (delivery.email?.ok) payment.receiptEmailedAt = now;
    if (delivery.sms?.ok) payment.receiptTextedAt = now;
    await payment.save();

    const anySent = Object.values(delivery).some((r) => r?.ok);
    if (!anySent) {
      const reasons = Object.values(delivery).map((r) => r?.reason).filter(Boolean).join("; ");
      return res.status(502).json({ error: `Receipt not sent: ${reasons || "unknown error"}` });
    }

    return res.json({ success: true, delivery });
  } catch (error) {
    console.error("Send receipt error:", error);
    return res.status(500).json({ error: "Failed to send receipt." });
  }
}

export async function deletePayment(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid payment ID." });
  }

  try {
    const deleted = await Payment.findOneAndDelete({
      _id: req.params.id,
      userId: DPS_SCOPE,
    });
    if (!deleted) return res.status(404).json({ error: "Payment not found." });
    return res.json({ success: true });
  } catch (error) {
    console.error("Delete payment error:", error);
    return res.status(500).json({ error: "Failed to delete payment." });
  }
}
