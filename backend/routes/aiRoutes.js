import express from "express";
import { requireAuth, requireStaff } from "../middleware/authMiddleware.js";
import {
  chatWithAssistant,
  generateContactSummary,
  generateCampaignCopy,
  naturalLanguageSearch,
  smartFollowUps,
  aiScheduleAppointment,
  smartReplySuggestions,
  autoTagContact,
  meetingPrepBrief,
  revenueInsights,
  polishMessage,
} from "../controllers/aiController.js";
import { documentQA } from "../controllers/documentQAController.js";
import { getStats, clearCache } from "../services/llmCache.js";

const router = express.Router();

router.use(requireAuth, requireStaff);

router.post("/chat", chatWithAssistant);
router.post("/contact-summary", generateContactSummary);
router.post("/campaign-copy", generateCampaignCopy);
router.post("/search", naturalLanguageSearch);
router.post("/follow-ups", smartFollowUps);
router.post("/schedule", aiScheduleAppointment);
router.post("/smart-replies", smartReplySuggestions);
router.post("/auto-tag", autoTagContact);
router.post("/meeting-prep", meetingPrepBrief);
router.post("/insights", revenueInsights);
router.post("/polish", polishMessage);
router.post("/document-qa", documentQA);

// LLM cache observability: hits/misses/coalesced + manual clear.
router.get("/cache-stats", (_req, res) => {
  res.json({ cache: getStats() });
});

router.post("/cache-clear", (_req, res) => {
  clearCache();
  res.json({ ok: true, cache: getStats() });
});

router.get("/models", async (_req, res) => {  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return res.status(503).json({ error: "GROQ_API_KEY not set" });
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { "Authorization": `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    const models = (data.data || []).map((m) => m.id);
    return res.json({ models });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;