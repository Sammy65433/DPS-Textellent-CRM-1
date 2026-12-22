import mongoose from "mongoose";
import SmsSuppression from "../models/SmsSuppression.js";
import { recordSmsOptOut } from "../services/smsSuppression.js";
import { normalizeSmsPhone } from "../services/marketingCompliance.js";
import { logAudit } from "../services/auditLog.js";

const DPS_SCOPE = "user123";

export async function listSmsSuppressions(_req, res) {
  try {
    const suppressions = await SmsSuppression.find({ userId: DPS_SCOPE })
      .sort({ optedOutAt: -1 })
      .limit(1000)
      .lean();
    return res.json(suppressions);
  } catch (error) {
    console.error("List SMS suppressions failed:", error);
    return res.status(500).json({ error: "Failed to fetch SMS suppressions." });
  }
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Compliance export: every suppression row with its opt-out/opt-in trail.
export async function exportSmsSuppressions(_req, res) {
  try {
    const suppressions = await SmsSuppression.find({ userId: DPS_SCOPE })
      .sort({ optedOutAt: -1 })
      .limit(10000)
      .lean();

    const rows = [
      ["phone", "phoneKey", "status", "source", "keyword", "optedOutAt", "optedInAt", "createdAt", "updatedAt"],
      ...suppressions.map((s) => [
        s.phone,
        s.phoneKey,
        s.optedInAt ? "re_opted_in" : "suppressed",
        s.source,
        s.keyword,
        s.optedOutAt ? new Date(s.optedOutAt).toISOString() : "",
        s.optedInAt ? new Date(s.optedInAt).toISOString() : "",
        s.createdAt ? new Date(s.createdAt).toISOString() : "",
        s.updatedAt ? new Date(s.updatedAt).toISOString() : "",
      ]),
    ];

    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const filename = `sms-suppressions-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(csv);
  } catch (error) {
    console.error("Export SMS suppressions failed:", error);
    return res.status(500).json({ error: "Failed to export SMS suppressions." });
  }
}

export async function createSmsSuppression(req, res) {
  const phone = normalizeSmsPhone(req.body?.phone);
  if (!/^\d{7,15}$/.test(phone)) {
    return res.status(400).json({ error: "Enter a valid phone number." });
  }

  try {
    const suppression = await recordSmsOptOut(phone, {
      source: "manual",
      keyword: "manual",
    });
    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "sms.suppression.add",
      targetType: "phone",
      targetId: phone,
    });
    return res.status(201).json(suppression);
  } catch (error) {
    console.error("Create SMS suppression failed:", error);
    return res.status(500).json({ error: "Failed to add SMS suppression." });
  }
}

export async function deleteSmsSuppression(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid suppression ID." });
  }

  try {
    const deleted = await SmsSuppression.findOneAndDelete({
      _id: req.params.id,
      userId: DPS_SCOPE,
    });
    if (!deleted) {
      return res.status(404).json({ error: "Suppression not found." });
    }

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "sms.suppression.remove",
      targetType: "phone",
      targetId: deleted.phone,
      details: "Suppression removed; contact consent fields were not changed.",
    });
    return res.json({ success: true, message: "Suppression removed." });
  } catch (error) {
    console.error("Delete SMS suppression failed:", error);
    return res.status(500).json({ error: "Failed to remove SMS suppression." });
  }
}
