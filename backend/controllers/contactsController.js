import mongoose from "mongoose";
import Contact from "../models/Contact.js";
import { dpsFetch } from "../services/dpsFetch.js";
import { fetchAllAppointments, computeVisitStats } from "../services/visitStats.js";
import { logAudit } from "../services/auditLog.js";
import {
  appointmentEmailConsent,
  appointmentSmsConsent,
  parseConsentValue,
} from "../services/marketingCompliance.js";

const DPS_CONTACT_SCOPE = "user123";

const cleanEmail = (value) =>
  String(value ?? "").trim().toLowerCase();

const cleanPhone = (value) =>
  String(value ?? "").replace(/\D/g, "");

function validEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeClientNeeds(value) {
  if (!Array.isArray(value)) return undefined;
  return value
    .slice(0, 50)
    .map((item) => ({
      label: String(item?.label ?? "").trim().slice(0, 200),
      done: item?.done === true,
      doneDate:
        item?.done === true && DATE_KEY.test(String(item?.doneDate ?? ""))
          ? String(item.doneDate)
          : "",
    }))
    .filter((item) => item.label);
}

function contactFields(body = {}) {
  const birthdayRaw = String(body.birthday ?? "").trim();
  let birthday = null;
  if (birthdayRaw) {
    const d = new Date(birthdayRaw);
    if (!Number.isNaN(d.getTime())) birthday = d;
  }

  return {
    firstName: String(body.firstName ?? "").trim(),
    lastName: String(body.lastName ?? "").trim(),
    phone: cleanPhone(body.phone),
    email: cleanEmail(body.email),
    tags: String(body.tags ?? "").trim(),
    notes: String(body.notes ?? "").trim(),
    birthday,
    customFields: (body.customFields && typeof body.customFields === "object") ? body.customFields : undefined,
    clientNeeds: sanitizeClientNeeds(body.clientNeeds),
  };
}

function validateFields(fields) {
  if (!/^\d{7,15}$/.test(fields.phone)) {
    return "Enter a valid phone number.";
  }
  if (!validEmail(fields.email) || fields.email.length > 254) {
    return "Enter a valid email address.";
  }
  if (fields.firstName.length > 100 || fields.lastName.length > 100) {
    return "Contact name is too long.";
  }
  if (fields.tags.length > 500 || fields.notes.length > 5000) {
    return "Tags or notes are too long.";
  }
  return null;
}

function consentDate(value) {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function consentSource(value, fallback = "manual") {
  return String(value ?? fallback).trim().slice(0, 100);
}

function consentPatch(body = {}) {
  const patch = {};
  const now = new Date();

  const smsConsent = parseConsentValue(body.smsMarketingConsent);
  if (smsConsent !== null) {
    patch.smsMarketingConsent = smsConsent;
    if (smsConsent) {
      patch.smsConsentSource = consentSource(body.smsConsentSource);
      patch.smsConsentAt = consentDate(body.smsConsentAt) || now;
    }
  }
  if (body.smsConsentSource !== undefined) {
    patch.smsConsentSource = consentSource(body.smsConsentSource, "");
  }
  if (body.smsConsentAt !== undefined) {
    patch.smsConsentAt = consentDate(body.smsConsentAt);
  }
  if (body.smsOptedOut === true) {
    patch.smsMarketingConsent = false;
    patch.smsOptedOutAt = now;
  } else if (body.smsOptedOut === false) {
    patch.smsOptedOutAt = null;
  }
  if (body.smsOptedOutAt !== undefined) {
    patch.smsOptedOutAt = consentDate(body.smsOptedOutAt);
  }

  const emailConsent = parseConsentValue(body.emailMarketingConsent);
  if (emailConsent !== null) {
    patch.emailMarketingConsent = emailConsent;
    if (emailConsent) {
      patch.emailConsentSource = consentSource(body.emailConsentSource);
      patch.emailConsentAt = consentDate(body.emailConsentAt) || now;
    }
  }
  if (body.emailConsentSource !== undefined) {
    patch.emailConsentSource = consentSource(body.emailConsentSource, "");
  }
  if (body.emailConsentAt !== undefined) {
    patch.emailConsentAt = consentDate(body.emailConsentAt);
  }
  if (body.emailOptedOut === true) {
    patch.emailMarketingConsent = false;
    patch.emailOptedOutAt = now;
  } else if (body.emailOptedOut === false) {
    patch.emailOptedOutAt = null;
  }
  if (body.emailOptedOutAt !== undefined) {
    patch.emailOptedOutAt = consentDate(body.emailOptedOutAt);
  }

  return patch;
}

function consentCreateFields(body = {}) {
  return {
    smsMarketingConsent: false,
    smsConsentSource: "",
    smsConsentAt: null,
    smsOptedOutAt: null,
    emailMarketingConsent: false,
    emailConsentSource: "",
    emailConsentAt: null,
    emailOptedOutAt: null,
    ...consentPatch(body),
  };
}

export async function createContact(req, res) {
  const fields = contactFields(req.body);
  const validationError = validateFields(fields);

  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const contact = await Contact.create({
      ...fields,
      ...consentCreateFields(req.body),
      userId: DPS_CONTACT_SCOPE,
    });
    return res.status(201).json(contact);
  } catch (error) {
    console.error("Create contact error:", error);
    return res.status(500).json({ error: "Failed to create contact." });
  }
}

export async function getContacts(_req, res) {
  try {
    const contacts = await Contact.find({
      userId: DPS_CONTACT_SCOPE,
    }).sort({ createdAt: -1 });

    return res.status(200).json(contacts);
  } catch (error) {
    console.error("Get contacts error:", error);
    return res.status(500).json({ error: "Failed to fetch contacts." });
  }
}

export async function updateContact(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid contact ID." });
  }

  try {
    const existing = await Contact.findOne({
      _id: req.params.id,
      userId: DPS_CONTACT_SCOPE,
    });

    if (!existing) {
      return res.status(404).json({ error: "Contact not found." });
    }

    // PATCH is partial: merge supplied values with the stored contact so a
    // notes-only update does not wipe the name/phone and fail validation.
    const merged = {
      firstName: req.body?.firstName ?? existing.firstName,
      lastName: req.body?.lastName ?? existing.lastName,
      phone: req.body?.phone ?? existing.phone,
      email: req.body?.email ?? existing.email,
      tags: req.body?.tags ?? existing.tags,
      notes: req.body?.notes ?? existing.notes,
      birthday: req.body?.birthday === undefined ? existing.birthday : req.body.birthday,
      customFields: req.body?.customFields === undefined ? existing.customFields : req.body.customFields,
      clientNeeds: req.body?.clientNeeds === undefined ? existing.clientNeeds : req.body.clientNeeds,
    };

    const fields = contactFields(merged);
    const validationError = validateFields(fields);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const update = { ...fields };
    if (req.body?.birthday === undefined) {
      delete update.birthday;
    }
    if (req.body?.customFields === undefined) {
      delete update.customFields;
    }
    if (update.clientNeeds === undefined) {
      delete update.clientNeeds;
    }
    Object.assign(update, consentPatch(req.body));

    const contact = await Contact.findOneAndUpdate(
      { _id: req.params.id, userId: DPS_CONTACT_SCOPE },
      { $set: update },
      { new: true, runValidators: true }
    );

    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    return res.json(contact);
  } catch (error) {
    console.error("Update contact error:", error);
    return res.status(500).json({ error: "Failed to update contact." });
  }
}

// Bulk consent backfill: staff attest that selected contacts consented (or
// revoke consent). Opted-out contacts are never re-consented by this endpoint
// — an opt-out always wins over a staff attestation.
export async function bulkConsent(req, res) {
  const contactIds = Array.isArray(req.body?.contactIds) ? req.body.contactIds : [];
  const channel = ["sms", "email", "both"].includes(req.body?.channel)
    ? req.body.channel
    : null;
  const granted = req.body?.granted === true;
  const source = String(req.body?.source ?? "staff_attestation").trim().slice(0, 100) || "staff_attestation";

  if (!channel) {
    return res.status(400).json({ error: "Choose sms, email, or both." });
  }
  if (!contactIds.length || contactIds.length > 500 || contactIds.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ error: "Choose between 1 and 500 valid contacts." });
  }

  const ids = [...new Set(contactIds.map(String))];
  const now = new Date();
  const notOptedOut = (field) => ({
    $or: [{ [field]: null }, { [field]: { $exists: false } }],
  });

  try {
    const set = {};
    const optedOutGuard = { $and: [] };

    if (channel === "sms" || channel === "both") {
      set.smsMarketingConsent = granted;
      if (granted) {
        set.smsConsentSource = source;
        set.smsConsentAt = now;
      }
      optedOutGuard.$and.push(notOptedOut("smsOptedOutAt"));
    }
    if (channel === "email" || channel === "both") {
      set.emailMarketingConsent = granted;
      if (granted) {
        set.emailConsentSource = source;
        set.emailConsentAt = now;
      }
      optedOutGuard.$and.push(notOptedOut("emailOptedOutAt"));
    }

    const filter = {
      _id: { $in: ids },
      userId: DPS_CONTACT_SCOPE,
      ...(granted && optedOutGuard.$and.length ? optedOutGuard : {}),
    };

    const result = await Contact.updateMany(filter, { $set: set });
    const updated = result.modifiedCount ?? result.nModified ?? 0;
    const skipped = ids.length - updated;

    logAudit({
      staffUserId: req.user?._id,
      staffEmail: req.user?.email,
      action: "contacts.consent.bulk",
      targetType: "contacts",
      details: `${granted ? "grant" : "revoke"} ${channel} consent for ${updated} contact(s)${skipped ? ` (${skipped} skipped — opted out or unchanged)` : ""}; source=${source}`,
    });

    return res.json({ updated, skipped, channel, granted });
  } catch (error) {
    console.error("Bulk consent update failed:", error);
    return res.status(500).json({ error: "Failed to update consent." });
  }
}

export async function deleteContact(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "Invalid contact ID." });
  }

  try {
    const contact = await Contact.findOneAndDelete({
      _id: req.params.id,
      userId: DPS_CONTACT_SCOPE,
    });

    if (!contact) {
      return res.status(404).json({ error: "Contact not found." });
    }

    return res.json({
      success: true,
      message: "Contact deleted successfully.",
    });
  } catch (error) {
    console.error("Delete contact error:", error);
    return res.status(500).json({ error: "Failed to delete contact." });
  }
}

export async function importAppointmentContact(req, res) {
  const appointmentId = String(req.body?.appointmentId || "").trim();
  const appointmentType = req.body?.appointmentType === "realty" ? "realty" : "tax";

  if (!/^[0-9a-fA-F]{24}$/.test(appointmentId)) {
    return res.status(400).json({ message: "Invalid appointment ID." });
  }

  const apiUrl = process.env.DPS_API_URL?.replace(/\/$/, "");
  const staffKey = process.env.DPS_STAFF_API_KEY;

  if (!apiUrl || !staffKey) {
    return res.status(503).json({
      message: "DPS connection is not configured.",
    });
  }

  try {
    const appointmentPath = appointmentType === "realty"
      ? "/api/realty-appointments"
      : "/api/appointments";
    const response = await dpsFetch(
      `${apiUrl}${appointmentPath}/${encodeURIComponent(appointmentId)}`,
      {
        headers: { "X-DPS-Staff-Key": staffKey },
        timeoutMs: 30000,
      }
    );

    if (response.status === 404) {
      return res.status(404).json({
        message: "Appointment not found.",
      });
    }

    if (!response.ok) {
      return res.status(502).json({
        message: "Could not verify appointment.",
      });
    }

    const appointment = await response.json();

    if (!appointment || typeof appointment !== "object" || Array.isArray(appointment)) {
      return res.status(502).json({
        message: "Unexpected DPS response.",
      });
    }

    const smsConsent = appointmentSmsConsent(appointment);
    const emailConsent = appointmentEmailConsent(appointment);
    const importedAt = new Date();

    const fields = {
      firstName: String(appointment.first_name ?? "").trim(),
      lastName: String(appointment.last_name ?? "").trim(),
      phone: cleanPhone(appointment.phone),
      email: cleanEmail(appointment.email),
      tags: "",
      notes: `Imported from DPS ${appointmentType} appointment.`,
      smsMarketingConsent: smsConsent.granted,
      smsConsentSource: smsConsent.source,
      smsConsentAt: smsConsent.granted ? importedAt : null,
      smsOptedOutAt: null,
      emailMarketingConsent: emailConsent.granted,
      emailConsentSource: emailConsent.source,
      emailConsentAt: emailConsent.granted ? importedAt : null,
      emailOptedOutAt: null,
    };

    const validationError = validateFields(fields);

    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const conditions = [{ phone: fields.phone }];
    if (fields.email) conditions.push({ email: fields.email });

    const existing = await Contact.findOne({
      userId: DPS_CONTACT_SCOPE,
      $or: conditions,
    });

    if (existing) {
      return res.json({
        created: false,
        contact: existing,
        message: "Contact already exists.",
      });
    }

    const contact = await Contact.create({
      ...fields,
      userId: DPS_CONTACT_SCOPE,
    });

    return res.status(201).json({
      created: true,
      contact,
      message: "Contact added.",
    });
  } catch (error) {
    console.error("Import appointment contact error:", error);
    return res.status(502).json({
      message: "Could not import appointment contact.",
    });
  }
}

// --- CSV import ---
function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];
  // parse header
  const parseLine = (line) => {
    const result = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        result.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result.map((v) => v.trim());
  };

  const header = parseLine(lines[0]).map((h) => h.toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    const obj = {};
    header.forEach((h, idx) => {
      obj[h] = values[idx] ?? "";
    });
    rows.push(obj);
  }
  return { header, rows };
}

export async function importContacts(req, res) {
  const csv = String(req.body?.csv ?? "");
  if (!csv.trim()) {
    return res.status(400).json({ error: "CSV content is required." });
  }

  const { header, rows } = parseCsv(csv);
  if (!header || header.length === 0) {
    return res.status(400).json({ error: "CSV must include a header row." });
  }

  const hasPhone = header.includes("phone");
  if (!hasPhone) {
    return res.status(400).json({ error: "CSV must include a 'phone' column." });
  }

  let created = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const smsConsent = parseConsentValue(
      row.sms_marketing_consent ??
        row.smsmarketingconsent ??
        row.sms_consent ??
        row.smsconsent ??
        row["sms consent"] ??
        row["sms marketing consent"]
    );
    const emailConsent = parseConsentValue(
      row.email_marketing_consent ??
        row.emailmarketingconsent ??
        row.email_consent ??
        row.emailconsent ??
        row["email consent"] ??
        row["email marketing consent"]
    );
    const consentedAt = new Date();

    const fields = {
      firstName: row.firstname || row.first_name || row["first name"] || "",
      lastName: row.lastname || row.last_name || row["last name"] || "",
      phone: String(row.phone || "").replace(/\D/g, ""),
      email: String(row.email || "").trim().toLowerCase(),
      tags: row.tags || "",
      notes: row.notes || "",
      birthday: row.birthday || "",
      smsMarketingConsent: smsConsent === true,
      smsConsentSource: smsConsent === true ? String(row.sms_consent_source || "CSV import").trim().slice(0, 100) : "",
      smsConsentAt: smsConsent === true ? consentedAt : null,
      smsOptedOutAt: null,
      emailMarketingConsent: emailConsent === true,
      emailConsentSource: emailConsent === true ? String(row.email_consent_source || "CSV import").trim().slice(0, 100) : "",
      emailConsentAt: emailConsent === true ? consentedAt : null,
      emailOptedOutAt: null,
    };

    const validationError =
      !/^\d{7,15}$/.test(fields.phone)
        ? "Invalid phone"
        : !fields.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)
          ? null
          : "Invalid email";

    if (validationError && validationError !== null) {
      errors.push({ row: i + 2, error: validationError });
      skipped++;
      continue;
    }

    // also validate email length
    if (fields.email.length > 254) {
      errors.push({ row: i + 2, error: "Email too long" });
      skipped++;
      continue;
    }

    try {
      // skip duplicates by phone
      const existing = await Contact.findOne({ userId: DPS_CONTACT_SCOPE, phone: fields.phone });
      if (existing) {
        skipped++;
        continue;
      }
      await Contact.create({ ...fields, userId: DPS_CONTACT_SCOPE });
      created++;
    } catch (error) {
      errors.push({ row: i + 2, error: error.message });
      skipped++;
    }
  }

  return res.status(200).json({ created, skipped, total: rows.length, errors });
}

// Visit stats: matches CRM contacts to DPS tax/realty appointments by phone
// and email, returning visit counts and last-visit dates per contact.
export async function getVisitStats(_req, res) {
  try {
    const contacts = await Contact.find({ userId: DPS_CONTACT_SCOPE });
    const appointments = await fetchAllAppointments();
    const stats = computeVisitStats(contacts, appointments);

    const result = {};
    for (const [contactId, stat] of stats.entries()) {
      result[contactId] = stat;
    }

    return res.json({ stats: result, appointmentCount: appointments.length });
  } catch (error) {
    console.error("Visit stats error:", error);
    return res.status(500).json({ error: "Failed to compute visit stats." });
  }
}
