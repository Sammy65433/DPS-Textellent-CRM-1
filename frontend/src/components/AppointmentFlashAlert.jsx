import { useCallback, useEffect, useRef, useState } from "react";
import { FaBell } from "react-icons/fa";
import { minutesUntilAppointment, todayInNY } from "../utils/appointmentTime";
import { resolvePreparerName } from "../utils/preparers";

const CRM_API_URL = import.meta.env.VITE_API_URL;
const POLL_MS = 60 * 1000;
const PING_POLL_MS = 30 * 1000;
const CANCELLED = new Set(["cancelled", "canceled"]);
const SHOWN_KEY = "dps-appt-flash-shown";
const PINGS_KEY = "dps-appt-pings-seen";

function currentUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

function loadJson(key, fallback) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function apptKey(appt) {
  return `${appt?._source || "appt"}:${appt?.id ?? appt?._id ?? ""}`;
}

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

// Polls upcoming appointments (auto 30m/5m flash) and staff-sent pings
// (manual alerts) so preparers get a popup on their screen.
export default function AppointmentFlashAlert() {
  const [active, setActive] = useState(null); // { type: "appt"|"ping", ... }
  const [customMessage, setCustomMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const shownRef = useRef(loadJson(SHOWN_KEY, {}));
  const seenPingsRef = useRef(loadJson(PINGS_KEY, []));
  const inFlightRef = useRef(false);

  const dismiss = useCallback(() => {
    setSendError("");
    setCustomMessage("");
    setActive(null);
  }, []);

  const checkAppointments = useCallback(async () => {
    if (inFlightRef.current || !CRM_API_URL) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    inFlightRef.current = true;
    try {
      const response = await fetch(`${CRM_API_URL}/api/staff/appointments`, {
        headers: authHeaders(),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data)) return;

      const user = currentUser();
      if (!user) return;
      const canViewAll = ["admin", "secretary"].includes(user.role);
      const myName = canViewAll ? null : resolvePreparerName(user);

      const today = todayInNY();
      const candidates = [];

      for (const appt of data) {
        if (CANCELLED.has(String(appt?.status || "").toLowerCase())) continue;
        if (String(appt?.appointment_date || "") !== today) continue;
        if (!canViewAll && myName && appt?.tax_preparer !== myName) continue;

        const mins = minutesUntilAppointment(appt);
        if (mins === null || mins <= 0 || mins > 30) continue;

        const threshold = mins <= 5 ? "5m" : "30m";
        const dedupeKey = `${apptKey(appt)}:${threshold}`;
        if (shownRef.current[dedupeKey]) continue;

        candidates.push({ appt, mins, threshold, dedupeKey });
      }

      candidates.sort((a, b) => a.mins - b.mins);
      const next = candidates[0];
      if (next) {
        shownRef.current[next.dedupeKey] = Date.now();
        saveJson(SHOWN_KEY, shownRef.current);
        setSendError("");
        setCustomMessage("");
        setActive({ type: "appt", ...next });
      }
    } catch {
      // Polling is best-effort; ignore transient failures.
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  const checkPings = useCallback(async () => {
    if (!CRM_API_URL || !localStorage.getItem("token")) return;
    try {
      const response = await fetch(`${CRM_API_URL}/api/staff/appointment-pings`, {
        headers: authHeaders(),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data) || !data.length) return;

      const unseen = data.filter((ping) => !seenPingsRef.current.includes(String(ping._id)));
      if (!unseen.length) return;

      // Mark all fetched pings as seen so each only pops once.
      const ids = data.map((p) => String(p._id));
      seenPingsRef.current = [...new Set([...seenPingsRef.current, ...ids])].slice(-100);
      saveJson(PINGS_KEY, seenPingsRef.current);

      setSendError("");
      setCustomMessage("");
      setActive({ type: "ping", ping: unseen[0] });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    checkAppointments();
    checkPings();
    const apptInterval = setInterval(checkAppointments, POLL_MS);
    const pingInterval = setInterval(checkPings, PING_POLL_MS);
    return () => {
      clearInterval(apptInterval);
      clearInterval(pingInterval);
    };
  }, [checkAppointments, checkPings]);

  async function sendAlert() {
    if (!active || sending) return;
    setSending(true);
    setSendError("");
    try {
      const message = customMessage.trim();
      if (active.type === "ping") {
        // Ping popups are notifications only — nothing to send back.
        dismiss();
        return;
      }
      const { appt } = active;
      const response = await fetch(
        `${CRM_API_URL}/api/staff/appointments/${appt.id}/alert`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            appointment_date: appt.appointment_date,
            appointment_time: appt.appointment_time,
            tax_preparer: appt.tax_preparer,
            first_name: appt.first_name,
            last_name: appt.last_name,
            service: appt.service,
            message: message || undefined,
          }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not send alert.");
      dismiss();
    } catch (error) {
      setSendError(error.message || "Could not send alert.");
    } finally {
      setSending(false);
    }
  }

  if (!active) return null;

  const isPing = active.type === "ping";
  const appt = isPing ? null : active.appt;
  const ping = isPing ? active.ping : null;
  const urgent = !isPing && active.threshold === "5m";
  const clientName = appt
    ? `${appt.first_name || ""} ${appt.last_name || ""}`.trim() || "A client"
    : "";

  return (
    <div className="appt-flash-overlay" role="alertdialog" aria-live="assertive">
      <div className={`appt-flash-card${urgent ? " urgent" : ""}${isPing ? " ping" : ""}`}>
        <div className="appt-flash-header">
          <FaBell className="appt-flash-icon" />
          <strong>
            {isPing
              ? "Message from the office"
              : urgent
                ? "Appointment starting soon!"
                : "Appointment in 30 minutes"}
          </strong>
        </div>
        <div className="appt-flash-body">
          {isPing ? (
            <>
              <div>{ping?.message || "Staff sent you an appointment alert."}</div>
              <div className="appt-flash-meta">
                For {ping?.preparer} · {ping?.createdAt ? new Date(ping.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}
              </div>
            </>
          ) : (
            <>
              <div><strong>{clientName}</strong> — {appt.service || "Appointment"}</div>
              <div className="appt-flash-meta">
                {appt.appointment_time} · {appt.tax_preparer}
              </div>
            </>
          )}
        </div>
        {!isPing && (
          <input
            type="text"
            className="appt-flash-input"
            placeholder="Optional message (e.g. client running 15 min late)"
            value={customMessage}
            maxLength={300}
            onChange={(e) => setCustomMessage(e.target.value)}
          />
        )}
        {sendError && <div className="appt-flash-error">{sendError}</div>}
        <div className="appt-flash-actions">
          {!isPing && (
            <button
              type="button"
              className="appt-flash-btn appt-flash-btn-primary"
              onClick={sendAlert}
              disabled={sending}
            >
              {sending ? "Sending..." : `Text ${appt.tax_preparer || "preparer"}`}
            </button>
          )}
          <button type="button" className="appt-flash-btn" onClick={dismiss}>
            {isPing ? "OK" : "Dismiss"}
          </button>
        </div>
      </div>
    </div>
  );
}
