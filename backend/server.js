import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import messageRoutes from "./routes/messages.js";
import contactRoutes from "./routes/contacts.js";
import contactListRoutes from "./routes/contactLists.js";
import mediaRoutes from "./routes/media.js";
import dripRoutes from "./routes/dripCampaigns.js";
import autoResponderRoutes from "./routes/autoResponders.js";
import supportRoutes from "./routes/support.js";
import { processDripEnrollments } from "./controllers/dripCampaignsController.js";
import templateRoutes from "./routes/templates.js";
import campaignRoutes from "./routes/campaigns.js";
import aiRoutes from "./routes/aiRoutes.js";
import emailRoutes from "./routes/emails.js";
import authRoutes from "./routes/authRoutes.js";
import internalContactLinkRoutes from "./routes/internalContactLinkRoutes.js";
import internalChatRoutes from "./routes/internalChat.js";
import twilioVoiceRoutes from "./routes/twilioVoice.js";
import vapiWebhookRoutes from "./routes/vapiWebhook.js";
import vapiToolsRoutes from "./routes/vapiTools.js";
import paymentRoutes from "./routes/payments.js";
import { startWinBackScheduler } from "./services/winBackScheduler.js";
import { startBookingConfirmScheduler } from "./services/bookingConfirmScheduler.js";
import { startSmsRetryScheduler } from "./services/smsRetryService.js";

import { connectDB } from "./config/db.js";
import AuditLog from "./models/AuditLog.js";
import Contact from "./models/Contact.js";
import { startCampaignScheduler } from "./services/campaignScheduler.js";
import { startBirthdayScheduler, runBirthdayTick } from "./services/birthdayScheduler.js";
import { startAppointmentAlertScheduler, sendPreparerAlert } from "./services/appointmentAlerts.js";
import { resolvePreparerForUser } from "./services/preparerDirectory.js";
import AppointmentAlert from "./models/AppointmentAlert.js";
import { inviteStaff, listStaff, setStaffActive } from "./controllers/staffController.js";
import {
  requireAuth,
  requireStaff,
  requireAdmin,
} from "./middleware/authMiddleware.js";
import contactLinkRoutes from "./routes/contactLinkRoutes.js";
import smsSuppressionRoutes from "./routes/smsSuppressions.js";
import emailPreferenceRoutes from "./routes/emailPreferences.js";
import staffDocumentRoutes from "./routes/staffDocumentRoutes.js";
import sharedDocumentRoutes from "./routes/sharedDocuments.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { dpsFetch } from "./services/dpsFetch.js";

dotenv.config();

const app = express();

// Render runs behind one proxy: keep client IPs correct for the login limiter.
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(securityHeaders);

app.use(
  cors({
    origin: true, // reflect request origin (allows all browser origins)
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Media uploads are base64 JSON (~1.37x file size) — allow a larger body
// for that route only; everything else keeps the tight 1mb limit.
app.use("/api/media", express.json({ limit: "20mb" }));
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  if (req.method === "OPTIONS") {
    res.header("Access-Control-Allow-Origin", req.headers.origin || "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.header("Access-Control-Allow-Credentials", "true");
    return res.sendStatus(204);
  }
  next();
});

connectDB();

// Integration tests can use the real API and MongoDB without running
// production schedulers that might send unrelated campaign emails.
if (process.env.CRM_DISABLE_SCHEDULERS !== "true") {
  startCampaignScheduler();
  startBirthdayScheduler();
  startWinBackScheduler();
  startBookingConfirmScheduler();
  startSmsRetryScheduler();
  startAppointmentAlertScheduler();
  setInterval(() => { processDripEnrollments(); }, 60 * 1000);
}

app.get("/", (_req, res) => {
  res.send("Textellent backend running");
});

app.use("/api/auth", authRoutes);

app.post(
  "/api/admin/staff",
  requireAuth,
  requireAdmin,
  inviteStaff
);

app.get(
  "/api/admin/staff",
  requireAuth,
  requireAdmin,
  listStaff
);

app.patch(
  "/api/admin/staff/:id",
  requireAuth,
  requireAdmin,
  setStaffActive
);
app.use("/api/contact-links", contactLinkRoutes);
// Public CAN-SPAM unsubscribe endpoint (signed token, no staff auth).
app.use("/api/email-preferences", emailPreferenceRoutes);
app.use("/api/templates", templateRoutes);
app.use("/api/campaigns", campaignRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/emails", emailRoutes);

app.post(
  "/api/birthdays/run",
  requireAuth,
  requireStaff,
  async (_req, res) => {
    try {
      const result = await runBirthdayTick();
      return res.json({ ok: true, ...result });
    } catch (error) {
      console.error("Birthday run failed:", error);
      return res.status(500).json({ error: "Birthday run failed." });
    }
  }
);
app.use("/api/messages", messageRoutes);
app.use("/api/sms-suppressions", smsSuppressionRoutes);
app.use("/api/twilio", twilioVoiceRoutes);
app.use("/api/vapi", vapiWebhookRoutes);
app.use("/api/vapi-tools", vapiToolsRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/contacts", contactRoutes);
app.use("/api/contact-lists", contactListRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/drip-campaigns", dripRoutes);
app.use("/api/auto-responders", autoResponderRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/staff", staffDocumentRoutes);
// Public client document downloads — the share token is the credential.
app.use("/api/shared-documents", sharedDocumentRoutes);

// Block time proxy (staff only)
app.post(
  "/api/staff/appointments/block",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({ message: "DPS connection is not configured." });
    }
    try {
      const upstream = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/block`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );
      const data = await upstream.json().catch(() => ({}));
      return res.status(upstream.status).json(data);
    } catch (error) {
      console.error("Block time proxy failed:", error);
      return res.status(502).json({ message: "Block time service unavailable." });
    }
  }
);


// Manual appointment alert: staff can text the assigned preparer on demand.
app.post(
  "/api/staff/appointments/:id/alert",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;
    const {
      appointment_date,
      appointment_time,
      tax_preparer,
      first_name,
      last_name,
      service,
      message,
    } = req.body || {};

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(String(appointment_date || "")) ||
      !appointment_time ||
      !tax_preparer
    ) {
      return res.status(400).json({
        message: "Appointment date, time, and preparer are required.",
      });
    }

    const result = await sendPreparerAlert(
      {
        id,
        appointment_date,
        appointment_time,
        tax_preparer,
        first_name,
        last_name,
        service,
      },
      "manual",
      message
    );

    if (!result.ok) {
      return res.status(502).json({ message: result.reason || "Could not send alert." });
    }

    return res.json({ message: `Alert sent to ${tax_preparer}.` });
  }
);

// Recent manual alerts addressed to the signed-in preparer. The CRM polls
// this so a popup can flash on the preparer's screen when staff send an alert.
app.get(
  "/api/staff/appointment-pings",
  requireAuth,
  requireStaff,
  async (req, res) => {
    try {
      const preparer = resolvePreparerForUser(req.user);
      if (!preparer) return res.json([]);

      const since = new Date(Date.now() - 15 * 60 * 1000);
      const alerts = await AppointmentAlert.find({
        kind: "manual",
        status: "sent",
        preparer,
        createdAt: { $gte: since },
      })
        .sort({ createdAt: -1 })
        .limit(10)
        .select("appointmentKey appointmentId preparer message createdAt");

      return res.json(alerts);
    } catch (error) {
      console.error("Appointment pings failed:", error?.message || error);
      return res.status(500).json({ message: "Could not load alerts." });
    }
  }
);

app.use("/api/internal/contact-links", internalContactLinkRoutes);
app.use("/api/internal/chat", internalChatRoutes);

app.get(
  "/api/staff/appointments",
  requireAuth,
  requireStaff,
  async (_req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments`,
        {
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS appointments upstream status:", response.status);
        return res.status(502).json({
          message: "Could not load DPS appointments.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS appointment request failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/appointments/:id",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: "Invalid appointment ID." });
    }

    const {
      service,
      tax_preparer,
      appointment_date,
      appointment_time,
      duration_minutes,
      visit_format,
      message,
      first_name,
      last_name,
      phone,
      email,
    } = req.body;

    if (
      !service ||
      !tax_preparer ||
      !/^\d{4}-\d{2}-\d{2}$/.test(appointment_date ?? "") ||
      !appointment_time ||
      ![10, 15, 30, 60, 90, 120].includes(Number(duration_minutes))
    ) {
      return res.status(400).json({
        message: "Complete all appointment fields.",
      });
    }

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify({
            service,
            tax_preparer,
            appointment_date,
            appointment_time,
            duration_minutes: Number(duration_minutes),
            visit_format,
            message,
            ...(first_name !== undefined ? { first_name } : {}),
            ...(last_name !== undefined ? { last_name } : {}),
            ...(phone !== undefined ? { phone } : {}),
            ...(email !== undefined ? { email } : {}),
          }),
          timeoutMs: 60000,
        }
      );

      return res.status(response.status).json(await response.json());
    } catch (error) {
      console.error("Staff appointment update failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/appointments/:id/cancel",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: "Invalid appointment ID." });
    }

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${id}/cancel`,
        {
          method: "PATCH",
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      return res.status(response.status).json(await response.json());
    } catch (error) {
      console.error("Staff cancellation failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/appointments/:id/confirm",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: "Invalid appointment ID." });
    }

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify({ status: "confirmed" }),
          timeoutMs: 60000,
        }
      );

      return res.status(response.status).json(await response.json());
    } catch (error) {
      console.error("Staff confirm failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/appointments/:id/archive",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: "Invalid appointment ID." });
    }

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${id}/archive`,
        {
          method: "PATCH",
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      return res.status(response.status).json(await response.json());
    } catch (error) {
      console.error("Staff archive failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.delete(
  "/api/staff/appointments/:id",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ message: "Invalid appointment ID." });
    }

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${id}`,
        {
          method: "DELETE",
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      return res.status(response.status).json(await response.json());
    } catch (error) {
      console.error("Staff delete failed:", error);
      return res.status(502).json({
        message: "DPS appointment service unavailable.",
      });
    }
  }
);

app.get(
  "/api/staff/appointments/availability",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const params = new URLSearchParams({
        date: String(req.query.date || ""),
        preparer: String(req.query.preparer || ""),
        duration_minutes: String(req.query.duration_minutes || ""),
      });

      const upstream = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/staff/availability?${params}`,
        {
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      if (!upstream.ok) {
        console.error("DPS availability upstream status:", upstream.status);
        return res.status(502).json({
          message: "Could not load DPS availability.",
        });
      }

      const data = await upstream.json();
      return res.json(data);
    } catch (error) {
      console.error("Staff availability proxy failed:", error);
      return res.status(502).json({
        message: "Availability service unavailable.",
      });
    }
  }
);

app.post(
  "/api/staff/appointments",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const upstream = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/staff`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      return res.status(upstream.status).json(await upstream.json());
    } catch (error) {
      console.error("Staff booking proxy failed:", error);
      return res.status(502).json({
        message: "Booking service unavailable.",
      });
    }
  }
);

app.get(
  "/api/staff/realty-appointments",
  requireAuth,
  requireStaff,
  async (_req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments`,
        {
          headers: {
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointments upstream status:", response.status);
        return res.status(502).json({
          message: "Could not load DPS realty appointments.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointments request failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);

app.post(
  "/api/staff/realty-appointments",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const upstream = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/staff`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      return res.status(upstream.status).json(await upstream.json());
    } catch (error) {
      console.error("Staff realty booking proxy failed:", error);
      return res.status(502).json({
        message: "Realty booking service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/realty-appointments/:id",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/${req.params.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointment update status:", response.status);
        return res.status(502).json({
          message: "Could not update DPS realty appointment.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointment update failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/realty-appointments/:id/confirm",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/${req.params.id}/confirm`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointment confirm status:", response.status);
        return res.status(502).json({
          message: "Could not confirm DPS realty appointment.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointment confirm failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/realty-appointments/:id/cancel",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/${req.params.id}/cancel`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointment cancel status:", response.status);
        return res.status(502).json({
          message: "Could not cancel DPS realty appointment.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointment cancel failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);

app.patch(
  "/api/staff/realty-appointments/:id/archive",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/${req.params.id}/archive`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointment archive status:", response.status);
        return res.status(502).json({
          message: "Could not archive DPS realty appointment.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointment archive failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);

app.delete(
  "/api/staff/realty-appointments/:id",
  requireAuth,
  requireStaff,
  async (req, res) => {
    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/realty-appointments/${req.params.id}`,
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          body: JSON.stringify(req.body),
          timeoutMs: 60000,
        }
      );

      if (!response.ok) {
        console.error("DPS realty appointment delete status:", response.status);
        return res.status(502).json({
          message: "Could not delete DPS realty appointment.",
        });
      }

      return res.json(await response.json());
    } catch (error) {
      console.error("DPS realty appointment delete failed:", error);
      return res.status(502).json({
        message: "DPS realty appointment service unavailable.",
      });
    }
  }
);


app.delete(
  "/api/staff/booking-messages/:id",
  requireAuth,
  requireStaff,
  async (req, res) => {
    const { id } = req.params;

    if (!process.env.DPS_API_URL || !process.env.DPS_STAFF_API_KEY) {
      return res.status(503).json({
        message: "DPS connection is not configured.",
      });
    }

    try {
      const response = await dpsFetch(
        `${process.env.DPS_API_URL}/api/appointments/${encodeURIComponent(id)}/clear-message`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-DPS-Staff-Key": process.env.DPS_STAFF_API_KEY,
          },
          timeoutMs: 60000,
        }
      );

      const upstreamBody = await response.json().catch(() => ({}));

      if (!response.ok) {
        console.error(
          "DPS clear-message upstream status:",
          response.status,
          upstreamBody
        );
        return res.status(response.status).json({
          message:
            upstreamBody.message ||
            upstreamBody.error ||
            "Could not delete the message.",
        });
      }

      try {
        await AuditLog.create({
          staffUserId: req.user._id,
          staffEmail: req.user.email,
          action: "delete_booking_message",
          targetType: "appointment",
          targetId: String(id),
          details: "Cleared client message from front-page booking.",
        });
      } catch (auditError) {
        console.error("Audit log write failed:", auditError);
      }

      return res.json({ message: "Message deleted." });
    } catch (error) {
      console.error("Delete booking message failed:", error);
      return res.status(502).json({
        message: "DPS booking message service unavailable.",
      });
    }
  }
);

const PORT = process.env.PORT || 5002;
const isMainModule =
  process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMainModule) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
