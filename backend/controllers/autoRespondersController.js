import mongoose from "mongoose";
import AutoResponder from "../models/AutoResponder.js";

const DPS_SCOPE = "user123";
const TYPES = ["out_of_office", "after_hours", "birthday", "win_back", "receptionist"];

// The "receptionist" automation toggles which Vapi assistant answers the
// DPS phone line. ON points the number at the full booking assistant; OFF
// points it at a lightweight "office closed / take a message" assistant.
async function setVapiReceptionist(active) {
  const apiKey = process.env.VAPI_API_KEY;
  const phoneNumberId = process.env.VAPI_PHONE_NUMBER_ID;
  const assistantId = active ? process.env.VAPI_ASSISTANT_ON_ID : process.env.VAPI_ASSISTANT_OFF_ID;
  if (!apiKey || !phoneNumberId || !assistantId) {
    throw new Error(
      "AI receptionist toggle is not configured. Set VAPI_API_KEY, VAPI_PHONE_NUMBER_ID, VAPI_ASSISTANT_ON_ID and VAPI_ASSISTANT_OFF_ID."
    );
  }
  const res = await fetch(`https://api.vapi.ai/phone-number/${phoneNumberId}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ assistantId }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Vapi phone-number update failed (${res.status}): ${detail.slice(0, 300)}`);
  }
}

// Reads which assistant is currently attached to the Vapi phone number so the
// CRM toggle reflects reality even if it was changed in the Vapi dashboard.
// Returns null when Vapi isn't configured or the lookup fails.
async function getVapiReceptionistActive() {
  const apiKey = process.env.VAPI_API_KEY;
  const phoneNumberId = process.env.VAPI_PHONE_NUMBER_ID;
  const onId = process.env.VAPI_ASSISTANT_ON_ID;
  if (!apiKey || !phoneNumberId || !onId) return null;
  try {
    const res = await fetch(`https://api.vapi.ai/phone-number/${phoneNumberId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const current = data.assistantId || data.assistant?.id || null;
    return current === onId;
  } catch {
    return null;
  }
}

export async function getAutoResponders(_req, res) {
  try {
    const items = await AutoResponder.find({ userId: DPS_SCOPE });
    // ensure all types exist
    const result = [];
    for (const t of TYPES) {
      let item = items.find((i) => i.type === t);
      if (!item) {
        item = await AutoResponder.create({ userId: DPS_SCOPE, type: t });
      }
      if (t === "receptionist") {
        const live = await getVapiReceptionistActive();
        if (live !== null && live !== item.active) {
          item.active = live;
          await item.save();
        }
      }
      result.push(item);
    }
    return res.json(result);
  } catch (error) {
    console.error("Get auto responders error:", error);
    return res.status(500).json({ error: "Failed to fetch auto responders." });
  }
}

export async function updateAutoResponder(req, res) {
  const type = req.params.type;
  if (!TYPES.includes(type)) {
    return res.status(400).json({ error: "Invalid auto responder type." });
  }
  try {
    let item = await AutoResponder.findOne({ userId: DPS_SCOPE, type });
    if (!item) item = await AutoResponder.create({ userId: DPS_SCOPE, type });
    if (req.body?.active !== undefined) item.active = !!req.body.active;
    if (req.body?.channels !== undefined && ["sms","email","both"].includes(req.body.channels)) item.channels = req.body.channels;
    if (req.body?.message !== undefined) item.message = String(req.body.message ?? "").trim();
    if (req.body?.smsMessage !== undefined) item.smsMessage = String(req.body.smsMessage ?? "").trim();
    if (req.body?.emailMessage !== undefined) item.emailMessage = String(req.body.emailMessage ?? "").trim();
    if (req.body?.startDate !== undefined) item.startDate = req.body.startDate ? new Date(req.body.startDate) : null;
    if (req.body?.endDate !== undefined) item.endDate = req.body.endDate ? new Date(req.body.endDate) : null;
    if (req.body?.startTime !== undefined) item.startTime = String(req.body.startTime ?? "").trim();
    if (req.body?.endTime !== undefined) item.endTime = String(req.body.endTime ?? "").trim();
    if (Array.isArray(req.body?.weekdays)) item.weekdays = req.body.weekdays;
    if (req.body?.sendTime !== undefined) item.sendTime = String(req.body.sendTime ?? "").trim();
    if (req.body?.inactiveDays !== undefined) {
      const days = Number(req.body.inactiveDays);
      if (Number.isFinite(days) && days >= 1 && days <= 3650) item.inactiveDays = Math.floor(days);
    }
    if (req.body?.aiPersonalize !== undefined) item.aiPersonalize = !!req.body.aiPersonalize;
    if (type === "receptionist" && req.body?.active !== undefined) {
      try {
        await setVapiReceptionist(item.active);
      } catch (vapiErr) {
        return res.status(502).json({ error: vapiErr.message });
      }
    }
    await item.save();
    return res.json(item);
  } catch (error) {
    console.error("Update auto responder error:", error);
    return res.status(500).json({ error: "Failed to update auto responder." });
  }
}
