const NY_TZ = "America/New_York";

const nyDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: NY_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Today's date (YYYY-MM-DD) in America/New_York.
export function todayInNY() {
  return nyDateFormatter.format(new Date());
}

function nyWallParts(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return {
    y: get("year"),
    mo: get("month"),
    d: get("day"),
    h: get("hour") % 24,
    mi: get("minute"),
    s: get("second"),
  };
}

// Converts an appointment's NY wall-clock date + "h:mm AM/PM" time into a UTC
// epoch ms. Mirrors the backend helper in services/appointmentAlerts.js.
export function appointmentStartEpoch(dateStr, timeStr) {
  const date = String(dateStr || "");
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(timeStr || "").trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !match) return null;

  let hour = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hour += 12;

  const [y, mo, d] = date.split("-").map(Number);
  const target = Date.UTC(y, mo - 1, d, hour, Number(match[2]));

  let utc = target;
  for (let i = 0; i < 2; i++) {
    const p = nyWallParts(new Date(utc));
    const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - utc;
    utc = target - offset;
  }
  return utc;
}

// Minutes from now until the appointment starts, or null if it can't be parsed.
export function minutesUntilAppointment(appt) {
  const start = appointmentStartEpoch(appt?.appointment_date, appt?.appointment_time);
  if (!start) return null;
  return (start - Date.now()) / 60000;
}
