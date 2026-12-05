import AuditLog from "../models/AuditLog.js";

// Fire-and-forget audit write for outbound staff actions (SMS, email,
// campaigns, drips, birthdays, AI document access). Never throws —
// auditing must not break the action it records.
export function logAudit({ staffUserId, staffEmail, action, targetType, targetId, details }) {
  AuditLog.create({
    staffUserId: staffUserId || undefined,
    staffEmail: staffEmail || undefined,
    action,
    targetType,
    targetId: targetId ? String(targetId) : undefined,
    details: details ? String(details).slice(0, 500) : undefined,
  }).catch((error) => {
    console.error("Audit log write failed:", error.message);
  });
}
