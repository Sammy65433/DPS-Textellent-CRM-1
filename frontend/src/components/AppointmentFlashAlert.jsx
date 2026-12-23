import { useCallback, useEffect, useRef, useState } from "react";
import { FaBell } from "react-icons/fa";
import { minutesUntilAppointment, todayInNY } from "../utils/appointmentTime";
import { resolvePreparerName } from "../utils/preparers";

const CRM_API_URL = import.meta.env.VITE_API_URL;
const POLL_MS = 60 * 1000;
const CANCELLED = new Set(["cancelled", "canceled"]);
const SHOWN_KEY = "dps-appt-flash-shown";

function currentUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

function loadShown() {
  try {
    return JSON.parse(sessionStorage.getItem(SHOWN_KEY) || "{}");
  } catch {
    return {};
  }
}

function markShown(key) {
  const shown = loadShown();
  shown[key] = Date.now();
  try {
    sessionStorage.setItem(SHOWN_KEY, JSON.stringify(shown));
  } catch {}
}

function apptKey(appt) {
  return `${appt?._source || "appt"}:${appt?.id ?? appt?._id ?? ""}`;
}

// Polls upcoming appointments and flashes a popup at the 30-minute and
// 5-minute marks so staff know a visit is starting soon.
export default function AppointmentFlashAlert() {
  const [active, setActive] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const shownRef = useRef(loadShown());
  const inFlightRef = useRef(false);

  const checkAppointments = useCallback(async () => {
    if (inFlightRef.current || !CRM_API_URL) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    inFlightRef.current = true;
    try {
      const response = await fetch(`${CRM_API_URL}/api/staff/appointments`, {
        headers: { Authorization: `Bearer ${token}` },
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
      if (next && !shownRef.current[next.dedupeKey]) {
        shownRef.current[next.dedupeKey] = Date.now();
        markShown(next.dedupeKey);
        setSendError("");
        setActive(next);
      }
    } catch {
      // Polling is best-effort; ignore transient failures.
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    checkAppointments();
    const interval = setInterval(checkAppointments, POLL_MS);
    return () => clearInterval(interval);
  }, [checkAppointments]);

  async function sendAlert() {
    if (!active || sending) return;
    setSending(true);
    setSendError("");
    try {
      const { appt } = active;
      const response = await fetch(
        `${CRM_API_URL}/api/staff/appointments/${appt.id}/alert`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
          body: JSON.stringify({
            appointment_date: appt.appointment_date,
            appointment_time: appt.appointment_time,
            tax_preparer: appt.tax_preparer,
            first_name: appt.first_name,
            last_name: appt.last_name,
            service: appt.service,
          }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not send alert.");
      setActive(null);
    } catch (error) {
      setSendError(error.message || "Could not send alert.");
    } finally {
      setSending(false);
    }
  }

  if (!active) return null;

  const { appt, mins, threshold } = active;
  const clientName = `${appt.first_name || ""} ${appt.last_name || ""}`.trim() || "A client";

  return (
    <div className="appt-flash-overlay" role="alertdialog" aria-live="assertive">
      <div className={`appt-flash-card${threshold === "5m" ? " urgent" : ""}`}>
        <div className="appt-flash-header">
          <FaBell className="appt-flash-icon" />
          <strong>
            {threshold === "5m" ? "Appointment starting soon!" : "Appointment in 30 minutes"}
          </strong>
        </div>
        <div className="appt-flash-body">
          <div><strong>{clientName}</strong> — {appt.service || "Appointment"}</div>
          <div className="appt-flash-meta">
            {appt.appointment_time} · {appt.tax_preparer}
          </div>
        </div>
        {sendError && <div className="appt-flash-error">{sendError}</div>}
        <div className="appt-flash-actions">
          <button
            type="button"
            className="appt-flash-btn appt-flash-btn-primary"
            onClick={sendAlert}
            disabled={sending}
          >
            {sending ? "Sending..." : `Text ${appt.tax_preparer || "preparer"}`}
          </button>
          <button
            type="button"
            className="appt-flash-btn"
            onClick={() => {
              setSendError("");
              setActive(null);
            }}
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
