import express from "express";
import CallLog from "../models/CallLog.js";
import Contact from "../models/Contact.js";

const router = express.Router();
const DPS_SCOPE = "user123";

const MAX_NOTES = 5000;
const MAX_TRANSCRIPT = 20000;

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function clip(value, max) {
  return String(value || "").trim().slice(0, max);
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return "";
}

// Contacts store digits only; Vapi sends E.164. Match on the full digit
// string or the last 10 digits (US numbers stored without country code).
async function findContactByPhone(fromDigits) {
  const candidates = [...new Set([fromDigits, fromDigits.slice(-10)])].filter(
    (p) => /^\d{7,15}$/.test(p)
  );
  if (!candidates.length) return null;
  return Contact.findOne({
    userId: DPS_SCOPE,
    phone: { $in: candidates },
  }).lean();
}

// The structured output schema is configured in Vapi and may use any of
// these key spellings — accept the common ones.
function extractMessageData(structured) {
  const data = structured && typeof structured === "object" ? structured : {};
  const name = firstDefined(
    data.name,
    data.callerName,
    data.fullName,
    data.caller_name
  );
  const [firstName, ...rest] = String(name).trim().split(/\s+/).filter(Boolean);
  const callbackPhone = digitsOnly(
    firstDefined(
      data.callbackNumber,
      data.callbackPhone,
      data.phoneNumber,
      data.phone,
      data.bestCallbackNumber
    )
  );
  const message = clip(
    firstDefined(data.message, data.reason, data.note, data.summary),
    1900
  );
  const email = clip(
    firstDefined(data.email, data.emailAddress, data.callerEmail),
    254
  ).toLowerCase();
  const priority = Boolean(
    data.priority ??
      data.urgent ??
      data.isPriority ??
      data.priorityMessage
  );
  const wantsAppointment = Boolean(
    data.appointmentRequested ?? data.wantsAppointment ?? data.bookingRequested
  );
  return {
    firstName: clip(firstName, 100),
    lastName: clip(rest.join(" "), 100),
    callbackPhone,
    message,
    email,
    priority,
    wantsAppointment,
  };
}

function buildNote({ extracted, summary, endedReason }) {
  const lines = [];
  const flag = extracted.priority ? "URGENT — " : "";
  if (extracted.message) {
    lines.push(`${flag}Phone message: ${extracted.message}`);
  } else if (summary) {
    lines.push(`${flag}Phone call: ${summary}`);
  } else {
    lines.push(`${flag}Phone call received (${endedReason || "no message"}).`);
  }
  if (extracted.wantsAppointment) {
    lines.push("Caller requested an appointment — confirm availability.");
  }
  const stamp = new Date().toISOString().slice(0, 10);
  lines.push(`— AI receptionist, ${stamp}`);
  return lines.join("\n");
}

async function appendNote(contactId, addition) {
  const contact = await Contact.findById(contactId).lean();
  if (!contact) return;
  const merged = `${contact.notes || ""}\n${addition}`.trim();
  await Contact.updateOne(
    { _id: contactId },
    { $set: { notes: merged.slice(-MAX_NOTES) } }
  );
}

// Vapi server webhook. Configure the phone number's Server URL (or the
// assistant's serverUrl) to https://<backend>/api/vapi/webhook and enable
// the "end-of-call-report" server message. Optional shared secret via
// VAPI_WEBHOOK_SECRET, sent by Vapi as the x-vapi-secret header.
router.post("/webhook", async (req, res) => {
  const secret = process.env.VAPI_WEBHOOK_SECRET;
  if (secret) {
    const provided =
      req.headers["x-vapi-secret"] || req.query?.secret || "";
    if (provided !== secret) {
      return res.status(401).json({ error: "Unauthorized." });
    }
  }

  const message = req.body?.message ?? req.body ?? {};
  const type = String(message.type || "");

  // Always acknowledge quickly — Vapi retries non-2xx responses.
  res.status(200).json({ ok: true });

  if (type !== "end-of-call-report") return;

  try {
    const call = message.call ?? {};
    const callId = clip(call.id || call.call_id || message.call_id, 100);
    if (!callId) return;

    const fromDigits = digitsOnly(call.customer?.number || call.customer?.sipUri || "");
    const transcript = clip(message.artifact?.transcript, MAX_TRANSCRIPT);
    const summary = clip(message.analysis?.summary, 4000);
    const extracted = extractMessageData(message.analysis?.structuredData);
    const endedReason = clip(message.endedReason, 100);

    const durationSec = Number(
      message.duration ?? call.duration ?? message.artifact?.duration
    );

    // Caller ID may be withheld — fall back to the number the agent
    // confirmed with the caller so the message still lands somewhere.
    const contactPhone = fromDigits || extracted.callbackPhone;
    const contact = contactPhone
      ? await findContactByPhone(contactPhone)
      : null;

    await CallLog.findOneAndUpdate(
      { userId: DPS_SCOPE, callSid: callId },
      {
        $set: {
          direction: "inbound",
          fromPhone: fromDigits,
          toPhone: "",
          contactId: contact?._id ?? null,
          status: "completed",
          ...(Number.isFinite(durationSec) ? { durationSec } : {}),
          summary,
          transcript,
          message: extracted.message,
          outcome: extracted.priority ? "priority-message" : "message",
          priority: extracted.priority,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Message-taking agent: always leave a note on the contact record.
    // Create the contact when the caller isn't already in the CRM.
    const note = buildNote({ extracted, summary, endedReason });

    if (contact) {
      await appendNote(contact._id, note);

      // Fill in blanks the agent collected, never overwrite existing data.
      const updates = {};
      if (!contact.firstName && extracted.firstName) {
        updates.firstName = extracted.firstName;
      }
      if (!contact.lastName && extracted.lastName) {
        updates.lastName = extracted.lastName;
      }
      if (!contact.email && extracted.email) {
        updates.email = extracted.email;
      }
      if (Object.keys(updates).length) {
        await Contact.updateOne({ _id: contact._id }, { $set: updates });
      }
    } else if (contactPhone) {
      await Contact.create({
        userId: DPS_SCOPE,
        firstName: extracted.firstName || "Unknown",
        lastName: extracted.lastName || "",
        phone: contactPhone,
        notes: note,
        tags: extracted.priority ? "phone-message, urgent" : "phone-message",
      });
    }
  } catch (error) {
    console.error("Vapi webhook processing failed:", error?.message || error);
  }
});

export default router;
