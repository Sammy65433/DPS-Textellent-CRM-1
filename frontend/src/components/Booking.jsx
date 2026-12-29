import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "./AppLayout";
import PrepBrief from "./PrepBrief";
import { PREPARER_DIRECTORY, resolvePreparerName } from "../utils/preparers";
import { todayInNY } from "../utils/appointmentTime";
import {
    FaCalendarAlt,
    FaClock,
    FaCommentDots,
    FaUser,
    FaStethoscope,
    FaChevronLeft,
    FaChevronRight,
    FaPlus,
    FaTimes,
    FaCheck,
    FaBan,
    FaEnvelope,
    FaPhone,
    FaMapMarkerAlt,
} from "react-icons/fa";

const CRM_API_URL = import.meta.env.VITE_API_URL;

const SERVICES = [
    "Tax Consultation",
    "Personal Tax Preparation",
    "Business Tax Preparation",
    "Notary Public",
    "Mobile Notary Public",
    "S Corporation",
    "Amended Return",
    "Partnership, LLC & Form 8825",
    "Return for Estates and Trusts",
    "Tax Return Pickup",
    "Translation",
    "Form Preparation Support",
    "Copy & Fax",
    "Other Services",
    "Business Services",
];

const REALTY_SERVICES = [
    "Buying a Home",
    "Selling a Home",
    "Renting",
    "Investment Property",
    "Real Estate Consultation",
];

const REALTY_PREPARER = "DPS Realty";

const ALL_SERVICES = [...SERVICES, ...REALTY_SERVICES];

const PREPARERS = [
    "Pierre Polidor",
    "Dalia Pierre",
    "Severe Jacquet",
    "Jean P Cifrant",
    "Ricot Casimir",
];

const EMPTY_CUSTOMER = {
    first_name: "",
    last_name: "",
    phone: "",
    email: "",
};

function dateKey(date) {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
}

function dateFromKey(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function formatDate(value) {
    if (!value) return "";
    return dateFromKey(value).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
    });
}

function addDays(value, amount) {
    const date = dateFromKey(value);
    date.setDate(date.getDate() + amount);
    return dateKey(date);
}

function startOfWeek(value) {
    const date = dateFromKey(value);
    date.setDate(date.getDate() - date.getDay());
    return dateKey(date);
}

function shiftMonth(value, amount) {
    const date = dateFromKey(value);
    const lastDay = new Date(
        date.getFullYear(),
        date.getMonth() + amount + 1,
        0
    ).getDate();

    return dateKey(
        new Date(
            date.getFullYear(),
            date.getMonth() + amount,
            Math.min(date.getDate(), lastDay)
        )
    );
}

function timeToInput(value) {
    const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(value || "");
    if (!match) return "";

    const hour = (Number(match[1]) % 12) + (match[3] === "PM" ? 12 : 0);
    return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function inputToTime(value) {
    const [hours, minutes] = value.split(":").map(Number);
    const period = hours >= 12 ? "PM" : "AM";
    return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${period}`;
}

function appointmentTimestamp(appointment) {
    return `${appointment.appointment_date}T${timeToInput(appointment.appointment_time) || "00:00"
        }`;
}

function visitLabel(value) {
    if (value === "in_person") return "In person";
    if (value === "phone") return "Over the phone";
    if (value === "virtual") return "Virtual/online";
    return "Not specified";
}

const PREPARER_THEMES = {
    "Pierre Polidor": "pierre",
    "Dalia Pierre": "dalia",
    "Severe Jacquet": "severe",
    "Jean P Cifrant": "jean",
    "Ricot Casimir": "ricot",
};

function preparerTheme(name) {
    return PREPARER_THEMES[name] || "unassigned";
}

function formatTime(totalMinutes) {
    const hour24 = Math.floor(totalMinutes / 60);
    const minute = totalMinutes % 60;

    return `${hour24 % 12 || 12}:${String(minute).padStart(2, "0")} ${
        hour24 >= 12 ? "PM" : "AM"
    }`;
}

function getDisplayTimes(dateValue, duration) {
    const date = dateFromKey(dateValue);
    if (!date || date.getDay() === 0) return [];

    const month = date.getMonth() + 1;
    const taxSeason = month >= 2 && month <= 4;

    // Match the published office hours and the DPS API.
    const opens = taxSeason
        ? (date.getDay() === 6 ? 10 * 60 : 9 * 60)
        : 10 * 60;

    const closes = taxSeason
        ? (date.getDay() === 6 ? 19 * 60 : 21 * 60)
        : (date.getDay() === 6 ? 18 * 60 : 18 * 60);

    const times = [];

    for (let start = opens; start + duration <= closes; start += 15) {
        times.push(formatTime(start));
    }

    return times;
}

export default function Booking({ theme, onToggleTheme }) {
    const location = useLocation();
    const navigate = useNavigate();

    const [view, setView] = useState("month");
    const [day, setDay] = useState(() => dateKey(new Date()));

    const [openedAppointmentId, setOpenedAppointmentId] = useState(null);
    const [selectedAppointmentIds, setSelectedAppointmentIds] = useState([]);

    const [service, setService] = useState("");
    const [preparer, setPreparer] = useState("");
    const [duration, setDuration] = useState(30);
    const [visitFormat, setVisitFormat] = useState("");
    const [time, setTime] = useState("");
    const [slots, setSlots] = useState([]);
    const [loadingSlots, setLoadingSlots] = useState(false);

    const [showBlockForm, setShowBlockForm] = useState(false);
    const [blockTime, setBlockTime] = useState("");
    const [blockDuration, setBlockDuration] = useState(30);
    const [blockReason, setBlockReason] = useState("");
    const [blockPreparer, setBlockPreparer] = useState("");
    const [blocking, setBlocking] = useState(false);

    const [showAiSchedule, setShowAiSchedule] = useState(false);
    const [showBookingForm, setShowBookingForm] = useState(false);
    const [aiScheduleRequest, setAiScheduleRequest] = useState("");
    const [aiScheduleLoading, setAiScheduleLoading] = useState(false);
    const [aiScheduleMessage, setAiScheduleMessage] = useState("");

    const [customer, setCustomer] = useState(() => ({
        ...EMPTY_CUSTOMER,
        ...(location.state?.customer || {}),
    }));
    const [notes, setNotes] = useState("");
    const [contactSearch, setContactSearch] = useState("");
    const [contactResults, setContactResults] = useState([]);
    const [contactSearching, setContactSearching] = useState(false);

    async function searchContacts(q) {
        if (!q || q.trim().length < 2) {
            setContactResults([]);
            return;
        }
        setContactSearching(true);
        try {
            const res = await fetch(`${CRM_API_URL}/api/contacts`, {
                headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
            });
            const data = await res.json().catch(() => ([]));
            const list = Array.isArray(data) ? data : (data.contacts || []);
            const ql = q.toLowerCase().trim();
            const filtered = list.filter((c) => {
                const name = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
                return name.includes(ql) || (c.phone || "").includes(ql) || (c.email || "").toLowerCase().includes(ql);
            }).slice(0, 8);
            setContactResults(filtered);
        } catch {
            setContactResults([]);
        } finally {
            setContactSearching(false);
        }
    }

    const [submitting, setSubmitting] = useState(false);
    const [bookingError, setBookingError] = useState("");
    const [bookingSuccess, setBookingSuccess] = useState("");

    const [appointments, setAppointments] = useState([]);
    const [appointmentsError, setAppointmentsError] = useState("");
    const [realtyAppointments, setRealtyAppointments] = useState([]);
    const [realtyAppointmentsError, setRealtyAppointmentsError] = useState("");

    const currentUser = (() => {
        try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
    })();
    const canViewAll = ["admin", "secretary"].includes(currentUser?.role);
    const myPreparer = canViewAll ? null : resolvePreparerName(currentUser);

    useEffect(() => {
        if (myPreparer && !preparer) setPreparer(myPreparer);
    }, [myPreparer]);
    const [showAll, setShowAll] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    const [editing, setEditing] = useState(null);
    const [savingEdit, setSavingEdit] = useState(false);
    const [editError, setEditError] = useState("");
    const [editSuccess, setEditSuccess] = useState("");
    const editFormRef = useRef(null);
    const sidePanelRef = useRef(null);

    useEffect(() => {
        if (window.innerWidth <= 1050 && sidePanelRef.current) {
            sidePanelRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }, [day]);

    useEffect(() => {
        if (showBookingForm && window.innerWidth <= 1050) {
            requestAnimationFrame(() => {
                sidePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        }
    }, [showBookingForm]);

    const [cancellingId, setCancellingId] = useState(null);
    const [confirmingId, setConfirmingId] = useState(null);
    const [alertingId, setAlertingId] = useState(null);
    const [alertDraftId, setAlertDraftId] = useState(null);
    const [alertMessage, setAlertMessage] = useState("");
    const [cancelMessage, setCancelMessage] = useState("");
    const [cancelError, setCancelError] = useState("");

    const [prepBrief, setPrepBrief] = useState("");
    const [loadingPrep, setLoadingPrep] = useState(false);
    const [appointmentContacts, setAppointmentContacts] = useState({});
    const [invitingId, setInvitingId] = useState(null);
    const [importingId, setImportingId] = useState(null);

    const [contactMessage, setContactMessage] = useState("");
    const [contactError, setContactError] = useState("");

    useEffect(() => {
        const token = localStorage.getItem("token");

        if (!token || !CRM_API_URL) {
            setAppointmentsError("CRM login or API URL is missing.");
            return;
        }

        const controller = new AbortController();

        async function loadAppointments() {
            try {
                const response = await fetch(
                    `${CRM_API_URL}/api/staff/appointments`,
                    {
                        headers: { Authorization: `Bearer ${token}` },
                        signal: controller.signal,
                    }
                );

                if (!response.ok) {
                    throw new Error(`Could not load appointments (${response.status}).`);
                }

                const data = await response.json();

                if (!controller.signal.aborted) {
                    setAppointments(
                        Array.isArray(data)
                            ? data.map((appointment) => ({
                                  ...appointment,
                                  id: String(appointment.id ?? appointment._id ?? ""),
                                  bookingType: "tax",
                              }))
                            : []
                    );
                    setAppointmentsError("");
                }
            } catch (err) {
                if (err.name !== "AbortError") {
                    setAppointmentsError(err.message);
                }
            }
        }

        loadAppointments();
        return () => controller.abort();
    }, [refreshKey]);

    useEffect(() => {
        const token = localStorage.getItem("token");

        if (!token || !CRM_API_URL) {
            setRealtyAppointmentsError("CRM login or API URL is missing.");
            return;
        }

        const controller = new AbortController();

        async function loadRealtyAppointments() {
            try {
                const response = await fetch(
                    `${CRM_API_URL}/api/staff/realty-appointments`,
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem("token")}`,
                        },
                        signal: controller.signal,
                    }
                );

                if (!response.ok) {
                    throw new Error(
                        `Could not load realty appointments (${response.status}).`
                    );
                }

                const data = await response.json();

                if (!controller.signal.aborted) {
                    setRealtyAppointments(
                        Array.isArray(data)
                            ? data.map((appointment) => ({
                                  ...appointment,
                                  id: String(appointment.id ?? appointment._id ?? ""),
                                  bookingType: "realty",
                              }))
                            : []
                    );
                    setRealtyAppointmentsError("");
                }
            } catch (err) {
                if (err.name !== "AbortError") {
                    setRealtyAppointmentsError(err.message);
                }
            }
        }

        loadRealtyAppointments();
        return () => controller.abort();
    }, [refreshKey]);

    useEffect(() => {
        setTime("");
        setSlots([]);
        setBookingError("");

        const isRealtyService = REALTY_SERVICES.includes(service);
        const slotPreparer = isRealtyService ? REALTY_PREPARER : preparer;

        if (!day || !service || !slotPreparer || day < dateKey(new Date())) return;

        if (!CRM_API_URL) {
            setBookingError("VITE_API_URL is missing.");
            return;
        }

        const controller = new AbortController();

        async function loadSlots() {
            setLoadingSlots(true);

            try {
                const params = new URLSearchParams({
                    date: day,
                    preparer: slotPreparer,
                    duration_minutes: String(duration),
                });

                const response = await fetch(
                    `${CRM_API_URL}/api/staff/appointments/availability?${params}`,
                    {
                        headers: {
                            Authorization: `Bearer ${localStorage.getItem("token")}`,
                        },
                        signal: controller.signal,
                    }
                );

                if (!response.ok) {
                    throw new Error(`Availability request failed (${response.status}).`);
                }

                const data = await response.json();

                if (!Array.isArray(data.availableTimes)) {
                    throw new Error("Invalid availability response.");
                }

                if (!controller.signal.aborted) {
                    setSlots(
                        data.availableTimes.filter((slot) => {
                            if (day !== dateKey(new Date())) return true;

                            const inputTime = timeToInput(slot);
                            return (
                                inputTime &&
                                new Date(`${day}T${inputTime}`).getTime() > Date.now()
                            );
                        })
                    );
                }
            } catch (err) {
                if (err.name !== "AbortError") {
                    setBookingError(err.message);
                }
            } finally {
                if (!controller.signal.aborted) setLoadingSlots(false);
            }
        }

        loadSlots();
        return () => controller.abort();
    }, [day, service, preparer, duration, refreshKey]);

    const isRealtyService = REALTY_SERVICES.includes(service);

    useEffect(() => {
        if (editing) {
            editFormRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
            });
        }
    }, [editing?.id]);

    const scopedAppointments = canViewAll
        ? appointments
        : appointments.filter((a) => !myPreparer || a.tax_preparer === myPreparer);

    const activeAppointments = scopedAppointments
        .filter((appointment) =>
            ["booked", "confirmed"].includes(appointment.status)
        )
        .sort((a, b) =>
            appointmentTimestamp(a).localeCompare(appointmentTimestamp(b))
        );

    const activeRealtyAppointments = realtyAppointments
        .filter(
            (appointment) =>
                ["pending", "booked", "confirmed"].includes(appointment.status) &&
                (canViewAll || !myPreparer || (appointment.tax_preparer || REALTY_PREPARER) === myPreparer)
        )
        .map((appointment) => ({
            ...appointment,
            bookingType: "realty",
            tax_preparer: appointment.tax_preparer || REALTY_PREPARER,
            duration_minutes: appointment.duration_minutes || 30,
            visit_format: appointment.visit_format || "in_person",
        }));

    const allActiveAppointments = [
        ...activeAppointments,
        ...activeRealtyAppointments,
    ].sort((a, b) =>
        appointmentTimestamp(a).localeCompare(appointmentTimestamp(b))
    );

    const appointmentsForDate = (value) =>
        allActiveAppointments.filter(
            (appointment) => appointment.appointment_date === value
        );

    const selectedDate = dateFromKey(day);
    const monthStart = new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        1
    );
    const calendarStart = new Date(monthStart);
    calendarStart.setDate(1 - monthStart.getDay());

    const monthDays = Array.from({ length: 42 }, (_, index) => {
        const date = new Date(calendarStart);
        date.setDate(calendarStart.getDate() + index);
        return date;
    });

    const weekStart = startOfWeek(day);
    const weekDays = Array.from({ length: 7 }, (_, index) =>
        addDays(weekStart, index)
    );

    const dailyAppointments = appointmentsForDate(day);
    const visibleAppointments = showAll
        ? allActiveAppointments
        : dailyAppointments;
    const displayTimes = getDisplayTimes(day, duration);

    const openedAppointment = dailyAppointments.find(
        (appointment) => String(appointment.id) === String(openedAppointmentId)
    );

    function selectDay(value) {
        setDay(value);
        setShowAll(false);
        setOpenedAppointmentId(null);
        setBookingSuccess("");
    }

    function moveCalendar(direction) {
        if (view === "day") {
            selectDay(addDays(day, direction));
        } else if (view === "week") {
            selectDay(addDays(day, direction * 7));
        } else {
            selectDay(shiftMonth(day, direction));
        }
    }

    function moveYear(direction) {
        const date = dateFromKey(day);
        const targetYear = date.getFullYear() + direction;
        const lastDay = new Date(
            targetYear,
            date.getMonth() + 1,
            0
        ).getDate();

        selectDay(
            dateKey(
                new Date(
                    targetYear,
                    date.getMonth(),
                    Math.min(date.getDate(), lastDay)
                )
            )
        );
    }

    function openAppointment(appointment) {
        setDay(appointment.appointment_date);
        setOpenedAppointmentId(appointment.id);
        setShowAll(false);
    }

    async function handleBooking(event) {
        event.preventDefault();
        if (submitting) return;

        if (!service || (!isRealtyService && !preparer) || !time || !visitFormat) {
            setBookingError(
                isRealtyService
                    ? "Select a real estate service, time, and visit format."
                    : "Select a service, preparer, time, and visit format."
            );
            return;
        }

        if (day < dateKey(new Date())) {
            setBookingError("Choose today or a future date.");
            return;
        }

        const chosenTime = timeToInput(time);

        if (
            day === dateKey(new Date()) &&
            (!chosenTime ||
                new Date(`${day}T${chosenTime}`).getTime() <= Date.now())
        ) {
            setBookingError("Choose a future time.");
            return;
        }

        setSubmitting(true);
        setBookingError("");
        setBookingSuccess("");

        try {
            const response = await fetch(
                isRealtyService
                    ? `${CRM_API_URL}/api/staff/realty-appointments`
                    : `${CRM_API_URL}/api/staff/appointments`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                    body: JSON.stringify(
                        isRealtyService
                            ? {
                                  ...customer,
                                  service,
                                  tax_preparer: REALTY_PREPARER,
                                  appointment_date: day,
                                  appointment_time: time,
                                  duration_minutes: duration,
                                  visit_format: visitFormat,
                                  message: notes,
                              }
                            : {
                                  ...customer,
                                  service,
                                  tax_preparer: preparer,
                                  appointment_date: day,
                                  appointment_time: time,
                                  duration_minutes: duration,
                                  visit_format: visitFormat,
                                  message: notes,
                              }
                    ),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not book appointment.");
            }

            setBookingSuccess("Appointment booked successfully.");
            setCustomer({ ...EMPTY_CUSTOMER });
            setNotes("");
            setTime("");
            setVisitFormat("");
            setRefreshKey((current) => current + 1);
        } catch (err) {
            setBookingError(err.message);
            setRefreshKey((current) => current + 1);
        } finally {
            setSubmitting(false);
        }
    }

    async function saveEdit(event) {
        event.preventDefault();
        if (!editing || savingEdit) return;

        setSavingEdit(true);
        setEditError("");
        setEditSuccess("");

        const isRealtyEdit =
            editing.bookingType === "realty" || REALTY_SERVICES.includes(editing.service);

        try {
            const token = localStorage.getItem("token");
            if (!token) throw new Error("CRM login required.");

            const response = await fetch(
                isRealtyEdit
                    ? `${CRM_API_URL}/api/staff/realty-appointments/${editing.id}`
                    : `${CRM_API_URL}/api/staff/appointments/${editing.id}`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        service: editing.service,
                        tax_preparer: editing.tax_preparer,
                        appointment_date: editing.appointment_date,
                        appointment_time: editing.appointment_time,
                        duration_minutes: Number(editing.duration_minutes),
                        visit_format: editing.visit_format || null,
                        message: editing.message || "",

                    }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not update appointment.");
            }

            setEditSuccess("Appointment changes saved successfully.");
            setEditing(null);
            setRefreshKey((current) => current + 1);
        } catch (err) {
            setEditError(err.message);
        } finally {
            setSavingEdit(false);
        }
    }

    async function confirmRealtyBooking(appointment) {
        setConfirmingId(appointment.id);
        setCancelMessage("");
        setCancelError("");

        try {
            const response = await fetch(
                `${CRM_API_URL}/api/staff/realty-appointments/${appointment.id}/confirm`,
                {
                    method: "PATCH",
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                }
            );
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || "Could not confirm realty appointment.");
            }

            setCancelMessage("Realty appointment confirmed successfully.");
            setRefreshKey((current) => current + 1);
        } catch (error) {
            setCancelError(error.message);
        } finally {
            setConfirmingId(null);
        }
    }

    async function confirmTaxBooking(appointment) {
        setConfirmingId(appointment.id);
        setCancelMessage("");
        setCancelError("");

        try {
            const response = await fetch(
                `${CRM_API_URL}/api/staff/appointments/${appointment.id}/confirm`,
                {
                    method: "PATCH",
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                }
            );
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || "Could not confirm appointment.");
            }

            setCancelMessage("Appointment confirmed successfully.");
            setRefreshKey((current) => current + 1);
        } catch (error) {
            setCancelError(error.message);
        } finally {
            setConfirmingId(null);
        }
    }

    async function cancelBooking(appointment) {
        const name = `${appointment.first_name} ${appointment.last_name}`;

        if (
            !window.confirm(
                `Are you sure you want to cancel ${name}'s appointment? This will notify the customer.`
            )
        ) {
            return;
        }

        setCancellingId(appointment.id);
        setCancelMessage("");
        setCancelError("");

        const isRealty =
            appointment.bookingType === "realty" || REALTY_SERVICES.includes(appointment.service);

        try {
            const response = await fetch(
                isRealty
                    ? `${CRM_API_URL}/api/staff/realty-appointments/${appointment.id}/cancel`
                    : `${CRM_API_URL}/api/staff/appointments/${appointment.id}/cancel`,
                {
                    method: "PATCH",
                    headers: {
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not cancel appointment.");
            }

            setCancelMessage("Appointment cancelled successfully.");
            setEditing(null);
            setOpenedAppointmentId(null);
            setRefreshKey((current) => current + 1);
        } catch (err) {
            setCancelError(err.message);
        } finally {
            setCancellingId(null);
        }
    }

    async function addToContacts(appointment) {
        setImportingId(appointment.id);
        setContactMessage("");
        setContactError("");

        try {
            const response = await fetch(
                `${CRM_API_URL}/api/contacts/from-appointment`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                    body: JSON.stringify({
                        appointmentId: appointment.id,
                        appointmentType:
                            appointment.bookingType === "realty" || REALTY_SERVICES.includes(appointment.service)
                                ? "realty"
                                : "tax",
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not add contact.");
            }
if (!data.contact?._id) {
  throw new Error("No CRM contact was returned for this appointment.");
}

setAppointmentContacts((current) => ({
  ...current,
  [appointment.id]: data.contact,
}));

            setContactMessage(data.message || "Contact added.");
        } catch (err) {
            setContactError(err.message);
        } finally {
            setImportingId(null);
        }
    }
async function sendAccountLinkInvitation(appointment) {
  const contact = appointmentContacts[appointment.id];
  if (!contact?._id || invitingId) return;

  if (
    !window.confirm(
      `Send an account-link invitation to ${contact.email || "this contact"}?`
    )
  ) {
    return;
  }

  setInvitingId(appointment.id);
  setContactMessage("");
  setContactError("");

  try {
    const token = localStorage.getItem("token");
    if (!token) throw new Error("CRM login required.");

    const response = await fetch(
      `${CRM_API_URL}/api/contact-links/${encodeURIComponent(contact._id)}/request`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.message || "Could not send invitation.");
    }

    setContactMessage("Account-link invitation sent.");
  } catch (error) {
    setContactError(error.message || "Could not send invitation.");
  } finally {
    setInvitingId(null);
  }
}

    async function sendAppointmentAlert(appointment, message = "") {
        setAlertingId(appointment.id);
        setContactMessage("");
        setContactError("");
        try {
            const response = await fetch(
                `${CRM_API_URL}/api/staff/appointments/${appointment.id}/alert`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                    },
                    body: JSON.stringify({
                        appointment_date: appointment.appointment_date,
                        appointment_time: appointment.appointment_time,
                        tax_preparer: appointment.tax_preparer,
                        first_name: appointment.first_name,
                        last_name: appointment.last_name,
                        service: appointment.service,
                        message: message || undefined,
                    }),
                }
            );
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.message || "Could not send alert.");
            if (alertDraftId === appointment.id) {
                setAlertDraftId(null);
                setAlertMessage("");
            }
            setContactMessage(data.message || "Alert sent to preparer.");
        } catch (error) {
            setContactError(error.message || "Could not send alert.");
        } finally {
            setAlertingId(null);
        }
    }

    function openCampaignDraft(appointmentIds) {
        navigate("/campaigns", { state: { appointmentIds } });
    }

    function renderAppointmentActions(appointment) {
        return (
            <div className="booking-actions">
                <button
                    type="button"
                    onClick={() => {
                        setEditing({ ...appointment });
                        setEditError("");
                        setEditSuccess("");
                    }}
                >
                    Edit
                </button>

                {(appointment.bookingType === "realty" || REALTY_SERVICES.includes(appointment.service)) &&
                    appointment.status !== "confirmed" && (
                        <button
                            type="button"
                            disabled={confirmingId === appointment.id}
                            onClick={() => confirmRealtyBooking(appointment)}
                        >
                            {confirmingId === appointment.id ? "Confirming..." : "Confirm Realty"}
                        </button>
                    )}

                {!(appointment.bookingType === "realty" || REALTY_SERVICES.includes(appointment.service)) &&
                    appointment.status !== "confirmed" && (
                        <button
                            type="button"
                            disabled={confirmingId === appointment.id}
                            onClick={() => confirmTaxBooking(appointment)}
                        >
                            {confirmingId === appointment.id ? "Confirming..." : "Confirm"}
                        </button>
                    )}

                <button
                    className="cancel-button"
                    type="button"
                    disabled={cancellingId === appointment.id}
                    onClick={() => cancelBooking(appointment)}
                >
                    {cancellingId === appointment.id ? "Cancelling..." : "Cancel"}
                </button>

                <button
                    type="button"
                    disabled={importingId === appointment.id}
                    onClick={() => addToContacts(appointment)}
                >
                    {importingId === appointment.id ? "Adding..." : "Add to Contacts"}
                </button>

                {appointmentContacts[appointment.id]?._id && (
                    <button
                        type="button"
                        disabled={invitingId === appointment.id}
                        onClick={() => sendAccountLinkInvitation(appointment)}
                    >
                        {invitingId === appointment.id
                            ? "Sending invitation..."
                            : "Send Account-Link Invitation"}
                    </button>
                )}

                {canViewAll && PREPARER_DIRECTORY[appointment.tax_preparer]?.phone && (
                    <button
                        type="button"
                        disabled={alertingId === appointment.id}
                        onClick={() => {
                            const message = window.prompt(
                                `Optional message for ${appointment.tax_preparer} (e.g. client running 15 min late). Leave blank for standard alert.`,
                                ""
                            );
                            if (message === null) return;
                            sendAppointmentAlert(appointment, message);
                        }}
                    >
                        {alertingId === appointment.id ? "Alerting..." : "Send Alert"}
                    </button>
                )}

                <button
                    type="button"
                    onClick={() => openCampaignDraft([appointment.id])}
                >
                    Create Personal Campaign
                </button>
            </div>
        );
    }

    function renderCalendarAppointment(appointment) {
        return (
            <button
                key={appointment.id}
                type="button"
                className={`booking-calendar-event preparer-${preparerTheme(
                    appointment.tax_preparer
                )}`}
                onClick={() => openAppointment(appointment)}
                title={`${appointment.appointment_time} - ${appointment.first_name} ${appointment.last_name} - ${appointment.tax_preparer}`}
            >
                <span className="booking-event-time">
                    {appointment.appointment_time}
                </span>
                <span className="booking-event-name">
                    {appointment.first_name} {appointment.last_name}
                </span>
                <span className="booking-event-preparer">
                    {appointment.tax_preparer}
                    {appointment.message && (
                        <FaCommentDots className="booking-event-note-icon" />
                    )}
                </span>
            </button>
        );
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <main className="booking-page">
                <div className="booking-toolbar">
                    <div>
                        <h1><FaCalendarAlt style={{ marginRight: 10, verticalAlign: "middle" }} />Booking Calendar</h1>
                        <p>View appointments, manage visits, and coordinate preparers for DPS customers.</p>
                    </div>
                    <button
                        type="button"
                        className="booking-form-toggle"
                        onClick={() => setShowBookingForm((v) => !v)}
                        aria-expanded={showBookingForm}
                    >
                        <span className="booking-form-toggle-icon">
                            {showBookingForm ? "▾" : "▸"}
                        </span>
                        {showBookingForm ? "Hide booking form" : "Book appointment"}
                    </button>
                </div>

                {(() => {
                    const todayKey = todayInNY();
                    const todaysAppointments = allActiveAppointments
                        .filter((a) => String(a.appointment_date || "") === todayKey)
                        .sort((a, b) => appointmentTimestamp(a).localeCompare(appointmentTimestamp(b)));
                    if (!todaysAppointments.length) return null;
                    return (
                        <section className="booking-panel booking-alerts-panel" aria-label="Today's appointment alerts">
                            <div className="booking-alerts-heading">
                                <h2>Today's appointment alerts</h2>
                                <span className="booking-alerts-count">{todaysAppointments.length}</span>
                            </div>
                            <p className="booking-muted small">
                                Upcoming visits today. Use <strong>Text preparer</strong> to send an alert by SMS.
                            </p>
                            <div className="booking-alerts-list">
                                {todaysAppointments.map((appointment) => (
                                    <div key={appointment.id} className="booking-alert-row">
                                        <div className="booking-alert-info">
                                            <strong>{appointment.appointment_time}</strong>
                                            <span>
                                                {appointment.first_name} {appointment.last_name}
                                                {" · "}{appointment.service}
                                            </span>
                                            <span className="booking-muted small">{appointment.tax_preparer}</span>
                                        </div>
                                        {canViewAll && PREPARER_DIRECTORY[appointment.tax_preparer]?.phone && (
                                            <button
                                                type="button"
                                                className="booking-alert-send"
                                                disabled={alertingId === appointment.id}
                                                onClick={() => {
                                                    if (alertDraftId === appointment.id) {
                                                        setAlertDraftId(null);
                                                        setAlertMessage("");
                                                    } else {
                                                        setAlertDraftId(appointment.id);
                                                        setAlertMessage("");
                                                        setContactMessage("");
                                                        setContactError("");
                                                    }
                                                }}
                                            >
                                                {alertingId === appointment.id
                                                    ? "Sending..."
                                                    : `Text ${appointment.tax_preparer || "preparer"}`}
                                            </button>
                                        )}
                                    </div>
                                ))}
                                {alertDraftId && (() => {
                                    const draftAppt = todaysAppointments.find((a) => a.id === alertDraftId);
                                    if (!draftAppt) return null;
                                    return (
                                        <div className="booking-alert-draft">
                                            <label htmlFor="alert-message-input">
                                                Message for {draftAppt.tax_preparer} (optional — e.g. "client is running 15 min late"):
                                            </label>
                                            <div className="booking-alert-draft-row">
                                                <input
                                                    id="alert-message-input"
                                                    type="text"
                                                    value={alertMessage}
                                                    maxLength={300}
                                                    placeholder="Leave blank for standard appointment alert"
                                                    onChange={(e) => setAlertMessage(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter" && !alertingId) {
                                                            sendAppointmentAlert(draftAppt, alertMessage);
                                                        } else if (e.key === "Escape") {
                                                            setAlertDraftId(null);
                                                            setAlertMessage("");
                                                        }
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    className="booking-alert-send"
                                                    disabled={alertingId === draftAppt.id}
                                                    onClick={() => sendAppointmentAlert(draftAppt, alertMessage)}
                                                >
                                                    {alertingId === draftAppt.id ? "Sending..." : "Send text"}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="booking-alert-cancel"
                                                    onClick={() => {
                                                        setAlertDraftId(null);
                                                        setAlertMessage("");
                                                    }}
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                            {(contactMessage || contactError) && (
                                <p className={contactError ? "booking-status error" : "booking-status"} role="status">
                                    {contactError || contactMessage}
                                </p>
                            )}
                        </section>
                    );
                })()}

                <div className={`booking-workspace${showBookingForm ? "" : " booking-workspace-form-closed"}`}>
                    <section
                        className="booking-panel booking-calendar-panel"
                        aria-label="Appointment calendar"
                    >
                        <div className="booking-calendar-header">
                            <div className="booking-month-controls">
                                <button type="button" onClick={() => moveYear(-1)}>
                                    « Year
                                </button>

                                <button type="button" onClick={() => moveCalendar(-1)}>
                                    Previous
                                </button>

                                <strong>
                                    {view === "month"
                                        ? selectedDate.toLocaleDateString("en-US", {
                                            month: "long",
                                            year: "numeric",
                                        })
                                        : view === "week"
                                            ? `${formatDate(weekStart)} - ${formatDate(
                                                addDays(weekStart, 6)
                                            )}`
                                            : formatDate(day)}
                                </strong>

                                <button
                                    type="button"
                                    onClick={() => selectDay(dateKey(new Date()))}
                                >
                                    Today
                                </button>

                                <button type="button" onClick={() => moveCalendar(1)}>
                                    Next
                                </button>

                                <button type="button" onClick={() => moveYear(1)}>
                                    Year »
                                </button>
                            </div>

                            <div className="booking-legend" aria-label="Preparer color legend">
                                {PREPARERS.map((name) => (
                                    <span className="booking-legend-item" key={name}>
                                        <span
                                            className={`booking-legend-dot preparer-${preparerTheme(
                                                name
                                            )}`}
                                        />
                                        {name}
                                    </span>
                                ))}
                            </div>

                            <div
                                className="booking-view-switch"
                                role="group"
                                aria-label="Calendar view"
                            >
                                {["day", "week", "month"].map((option) => (
                                    <button
                                        key={option}
                                        type="button"
                                        onClick={() => setView(option)}
                                        aria-pressed={view === option}
                                    >
                                        {option[0].toUpperCase() + option.slice(1)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {view === "month" && (
                            <div className="booking-calendar" data-tour="booking-calendar">
                                {[
                                    "Sun",
                                    "Mon",
                                    "Tue",
                                    "Wed",
                                    "Thu",
                                    "Fri",
                                    "Sat",
                                ].map((name) => (
                                    <strong className="booking-weekday" key={name}>
                                        {name}
                                    </strong>
                                ))}

                                {monthDays.map((date) => {
                                    const value = dateKey(date);
                                    const daily = appointmentsForDate(value);
                                    const count = daily.length;

                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            className={`booking-day ${value === day ? "selected" : ""
                                                } ${date.getMonth() !== selectedDate.getMonth()
                                                    ? "outside"
                                                    : ""
                                                }`}
                                            onClick={() => selectDay(value)}
                                            aria-label={`${formatDate(value)}, ${count} appointments`}
                                            aria-pressed={value === day}
                                        >
                                            <strong>{date.getDate()}</strong>
                                            {count > 0 && (
                                                <span className="booking-count">
                                                    {count} booked
                                                </span>
                                            )}
                                            {count > 0 && (
                                                <div className="booking-day-dots">
                                                    {daily.map((appointment) => (
                                                        <span
                                                            key={appointment.id}
                                                            className={`booking-day-dot preparer-${preparerTheme(
                                                                appointment.tax_preparer
                                                            )}`}
                                                            title={`${appointment.appointment_time} - ${appointment.first_name} ${appointment.last_name} - ${appointment.tax_preparer}`}
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                            {count > 0 && count > 6 && (
                                                <span className="booking-day-more">
                                                    +{count - 6} more
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {view === "week" && (
                            <div className="booking-week-view">
                                {weekDays.map((value) => {
                                    const daily = appointmentsForDate(value);

                                    return (
                                        <div
                                            className={`booking-week-day ${value === day ? "selected" : ""
                                                }`}
                                            key={value}
                                        >
                                            <button
                                                type="button"
                                                className="booking-week-date"
                                                onClick={() => selectDay(value)}
                                                aria-pressed={value === day}
                                            >
                                                {dateFromKey(value).toLocaleDateString("en-US", {
                                                    weekday: "short",
                                                    month: "short",
                                                    day: "numeric",
                                                })}
                                                <span>{daily.length} booked</span>
                                            </button>

                                            {daily.length === 0 ? (
                                                <p className="booking-muted">No appointments</p>
                                            ) : (
                                                daily.map(renderCalendarAppointment)
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {view === "day" && (
                            <div className="booking-day-view">
                                <div className="booking-dashboard-heading">
                                    <div>
                                        <h2>Daily Dashboard</h2>
                                        <p className="booking-muted">
                                            {formatDate(day)} · {dailyAppointments.length}{" "}
                                            appointment
                                            {dailyAppointments.length === 1 ? "" : "s"}
                                        </p>
                                    </div>

                                    <div className="booking-legend">
                                        {PREPARERS.map((name) => (
                                            <span
                                                className="booking-legend-item"
                                                key={name}
                                            >
                                                <span
                                                    className={`booking-legend-dot preparer-${preparerTheme(
                                                        name
                                                    )}`}
                                                />
                                                {name}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                {dailyAppointments.length === 0 ? (
                                    <p>No appointments for this day.</p>
                                ) : (
                                    <div className="booking-dashboard-grid">
                                        {dailyAppointments.map((appointment) => (
                                            <button
                                                key={appointment.id}
                                                type="button"
                                                className={`booking-dashboard-card preparer-${preparerTheme(
                                                    appointment.tax_preparer
                                                )}`}
                                                onClick={() =>
                                                    openAppointment(appointment)
                                                }
                                                aria-label={`Open ${appointment.first_name} ${appointment.last_name} at ${appointment.appointment_time}`}
                                            >
                                                <span className="booking-dashboard-time">
                                                    {appointment.appointment_time}
                                                </span>
                                                <strong>
                                                    {appointment.first_name}{" "}
                                                    {appointment.last_name}
                                                </strong>
                                                <span>{appointment.service}</span>
                                                <span className="booking-dashboard-preparer">
                                                    {appointment.tax_preparer}
                                                </span>
                                                <span className="booking-dashboard-visit">
                                                    {visitLabel(
                                                        appointment.visit_format
                                                    )}{" "}
                                                    ·{" "}
                                                    {appointment.duration_minutes ??
                                                        30}{" "}
                                                    min
                                                </span>
                                                {appointment.message && (
                                                    <span className="booking-dashboard-note">
                                                        {appointment.message}
                                                    </span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="booking-day-appointments">
                            <h2>Appointments on {formatDate(day)}</h2>
                            <p className="booking-muted">
                                {dailyAppointments.length} active appointment
                                {dailyAppointments.length === 1 ? "" : "s"}
                            </p>

                            {realtyAppointmentsError && (
                                <p
                                    className="booking-status error"
                                    role="alert"
                                >
                                    {realtyAppointmentsError}
                                </p>
                            )}

                            {appointmentsError && (
                                <p className="booking-status error" role="alert">
                                    {appointmentsError}
                                </p>
                            )}

                            {dailyAppointments.length === 0 && !appointmentsError ? (
                                <p>No appointments for this day.</p>
                            ) : (
                                <div className="booking-day-appointment-list">
                                    {dailyAppointments.map((appointment) => (
                                        <button
                                            key={appointment.id}
                                            type="button"
                                            className={`booking-day-appointment-button preparer-${preparerTheme(
                                                appointment.tax_preparer
                                            )}`}
                                            aria-expanded={
                                                String(openedAppointmentId) === String(appointment.id)
                                            }
                                            onClick={() =>
                                                setOpenedAppointmentId((current) =>
                                                    String(current) === String(appointment.id)
                                                        ? null
                                                        : appointment.id
                                                )
                                            }
                                        >
                                            <strong>{appointment.appointment_time}</strong>
                                            <span>
                                                {appointment.first_name} {appointment.last_name}
                                                {appointment.message && (
                                                    <FaCommentDots
                                                        className="booking-note-icon"
                                                        title="Has client comments"
                                                    />
                                                )}
                                            </span>
                                            <small>
                                                {appointment.service} · {appointment.tax_preparer}
                                            </small>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {openedAppointment && (
                                <div className="booking-appointment booking-opened-details">
                                    <h3>
                                        {openedAppointment.first_name}{" "}
                                        {openedAppointment.last_name}
                                    </h3>
                                    <p>
                                        {formatDate(openedAppointment.appointment_date)} at{" "}
                                        {openedAppointment.appointment_time}
                                    </p>
                                    <p>
                                        {openedAppointment.service} ·{" "}
                                        {openedAppointment.tax_preparer} ·{" "}
                                        {openedAppointment.duration_minutes ?? 30} minutes
                                    </p>
                                    <p>
                                        Visit: {visitLabel(openedAppointment.visit_format)}
                                    </p>
                                    {openedAppointment.message && (
                                        <div className="booking-note">
                                            <strong>Client comments</strong>
                                            <p>{openedAppointment.message}</p>
                                        </div>
                                    )}
                                    <p>
                                        Phone: {openedAppointment.phone || "Not provided"}
                                    </p>
                                    <p>
                                        Email: {openedAppointment.email || "Not provided"}
                                    </p>

                                    <div className="mb-2">
                                        <button
                                            type="button"
                                            className="btn btn-outline-primary btn-sm"
                                            disabled={loadingPrep}
                                            onClick={async () => {
                                                setLoadingPrep(true);
                                                setPrepBrief("");
                                                try {
                                                    const token = localStorage.getItem("token");
                                                    const response = await fetch(
                                                        `${CRM_API_URL}/api/ai/meeting-prep`,
                                                        {
                                                            method: "POST",
                                                            headers: {
                                                                "Content-Type": "application/json",
                                                                Authorization: `Bearer ${token}`,
                                                            },
                                                            body: JSON.stringify({
                                                                appointment: openedAppointment,
                                                                contact: {
                                                                    firstName: openedAppointment?.first_name || "",
                                                                    lastName: openedAppointment?.last_name || "",
                                                                    email: openedAppointment?.email || "",
                                                                    phone: openedAppointment?.phone || "",
                                                                    notes: openedAppointment?.message || "",
                                                                },
                                                                messages: [],
                                                            }),
                                                        }
                                                    );
                                                    const data = await response.json().catch(() => ({}));
                                                    if (!response.ok) throw new Error(data.error || "Failed");
                                                    setPrepBrief(data.brief || "No brief available.");
                                                } catch (error) {
                                                    setPrepBrief("Could not generate prep brief.");
                                                } finally {
                                                    setLoadingPrep(false);
                                                }
                                            }}
                                        >
                                            {loadingPrep ? "Generating..." : "AI Prep Brief"}
                                        </button>
                                        {prepBrief && (
                                            <div className="booking-note mt-2">
                                                <strong>Prep Brief</strong>
                                                <PrepBrief text={prepBrief} />
                                            </div>
                                        )}
                                    </div>

                                    {renderAppointmentActions(openedAppointment)}

                                    <button
                                        type="button"
                                        className="booking-close-details"
                                        onClick={() => setOpenedAppointmentId(null)}
                                    >
                                        Close details
                                    </button>
                                </div>
                            )}
                        </div>
                    </section>

                    {showBookingForm && (
                    <aside className="booking-panel booking-side-panel" ref={sidePanelRef}>

                        <div className="booking-form-section" data-tour="booking-form">
                            <>
                            <div className="booking-ai-schedule mb-3" data-tour="booking-ai">
                                <button
                                    type="button"
                                    className="btn btn-outline-primary btn-sm"
                                    onClick={() => setShowAiSchedule((v) => !v)}
                                >
                                    {showAiSchedule ? "Hide AI Scheduler" : "AI Schedule"}
                                </button>

                                {showAiSchedule && (
                                    <div className="booking-ai-schedule-panel mt-2">
                                        <textarea
                                            className="form-control mb-2"
                                            rows={2}
                                            placeholder="e.g. Book Omar for 60-min tax prep next Tuesday afternoon"
                                            value={aiScheduleRequest}
                                            onChange={(e) => setAiScheduleRequest(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            disabled={aiScheduleLoading || !aiScheduleRequest.trim()}
                                            onClick={async () => {
                                                setAiScheduleLoading(true);
                                                setAiScheduleMessage("");
                                                try {
                                                    const token = localStorage.getItem("token");
                                                    const response = await fetch(
                                                        `${CRM_API_URL}/api/ai/schedule`,
                                                        {
                                                            method: "POST",
                                                            headers: {
                                                                "Content-Type": "application/json",
                                                                Authorization: `Bearer ${token}`,
                                                            },
                                                            body: JSON.stringify({
                                                                request: aiScheduleRequest.trim(),
                                                                preparers: PREPARERS,
                                                                services: SERVICES,
                                                            }),
                                                        }
                                                    );
                                                    const data = await response.json().catch(() => ({}));
                                                    if (!response.ok) throw new Error(data.error || "Scheduling failed.");

                                                    let s = data.suggestion;
                                                    if (!s && data.raw) {
                                                        try {
                                                            const m = String(data.raw).match(/\{[\s\S]*\}/);
                                                            if (m) s = JSON.parse(m[0]);
                                                        } catch { s = null; }
                                                    }
                                                    if (s) {
                                                        const applied = [];
                                                        const chosenService = s.service && SERVICES.includes(s.service) ? s.service : null;
                                                        const chosenPreparer = s.preparer && PREPARERS.includes(s.preparer) ? s.preparer : null;
                                                        const chosenDuration = s.duration ? Number(s.duration) : 30;
                                                        const chosenVisit = s.visitFormat || "in_person";
                                                        const chosenDate = s.date || day;
                                                        const chosenTime = s.time || null;

                                                        if (chosenService) { setService(chosenService); applied.push(`📋 Service: ${chosenService}`); }
                                                        if (chosenPreparer) { setPreparer(chosenPreparer); applied.push(`👤 Preparer: ${chosenPreparer}`); }
                                                        if (s.duration) { setDuration(chosenDuration); applied.push(`⏱ Duration: ${chosenDuration} min`); }
                                                        if (s.visitFormat) { setVisitFormat(chosenVisit); applied.push(`📍 Visit: ${chosenVisit}`); }
                                                        if (s.date) { setDay(chosenDate); applied.push(`📅 Date: ${chosenDate}`); }
                                                        if (s.time) { setTime(chosenTime); applied.push(`🕐 Time: ${chosenTime}`); }

                                                        // Look up client details from contacts
                                                        let clientFirst = "";
                                                        let clientLast = "";
                                                        let clientPhone = "";
                                                        let clientEmail = "";
                                                        if (s.clientName) {
                                                            applied.push(`🙋 Client: ${s.clientName}`);
                                                            try {
                                                                const cRes = await fetch(`${CRM_API_URL}/api/contacts`, {
                                                                    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
                                                                });
                                                                const cData = await cRes.json().catch(() => ([]));
                                                                const list = Array.isArray(cData) ? cData : (cData.contacts || []);
                                                                const nameLower = String(s.clientName).toLowerCase().trim();
                                                                const match = list.find((c) => {
                                                                    const full = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase().trim();
                                                                    return full === nameLower || full.includes(nameLower) || nameLower.includes(full);
                                                                });
                                                                if (match) {
                                                                    clientFirst = match.firstName || "";
                                                                    clientLast = match.lastName || "";
                                                                    clientPhone = match.phone || "";
                                                                    clientEmail = match.email || "";
                                                                    setCustomer((prev) => ({ ...prev, first_name: clientFirst, last_name: clientLast, phone: clientPhone, email: clientEmail }));
                                                                } else {
                                                                    const parts = String(s.clientName).trim().split(/\s+/);
                                                                    clientFirst = parts[0] || "";
                                                                    clientLast = parts.slice(1).join(" ") || "";
                                                                    setCustomer((prev) => ({ ...prev, first_name: clientFirst, last_name: clientLast }));
                                                                }
                                                            } catch (e) {
                                                                const parts = String(s.clientName).trim().split(/\s+/);
                                                                clientFirst = parts[0] || "";
                                                                clientLast = parts.slice(1).join(" ") || "";
                                                                setCustomer((prev) => ({ ...prev, first_name: clientFirst, last_name: clientLast }));
                                                            }
                                                        }

                                                        // Auto-book if all required details are present
                                                        const canAutoBook = chosenService && chosenPreparer && chosenDate && chosenTime && clientFirst && clientPhone && clientEmail;
                                                        if (canAutoBook) {
                                                            setSubmitting(true);
                                                            setBookingError("");
                                                            setBookingSuccess("");
                                                            try {
                                                                const bookRes = await fetch(`${CRM_API_URL}/api/staff/appointments`, {
                                                                    method: "POST",
                                                                    headers: {
                                                                        "Content-Type": "application/json",
                                                                        Authorization: `Bearer ${localStorage.getItem("token")}`,
                                                                    },
                                                                    body: JSON.stringify({
                                                                        first_name: clientFirst,
                                                                        last_name: clientLast,
                                                                        phone: clientPhone,
                                                                        email: clientEmail,
                                                                        service: chosenService,
                                                                        tax_preparer: chosenPreparer,
                                                                        appointment_date: chosenDate,
                                                                        appointment_time: chosenTime,
                                                                        duration_minutes: chosenDuration,
                                                                        visit_format: chosenVisit,
                                                                        message: s.notes || "",
                                                                    }),
                                                                });
                                                                const bookData = await bookRes.json().catch(() => ({}));
                                                                if (!bookRes.ok) throw new Error(bookData.message || "Auto-booking failed.");
                                                                setBookingSuccess(`Appointment booked for ${clientFirst} ${clientLast} on ${chosenDate} at ${chosenTime}.`);
                                                                setAiScheduleMessage(`✅ Booked!\n🙋 ${clientFirst} ${clientLast}\n📋 ${chosenService}\n👤 ${chosenPreparer}\n📅 ${chosenDate} at ${chosenTime}`);
                                                                setAiScheduleRequest("");
                                                            } catch (bookErr) {
                                                                setAiScheduleMessage(`⚠️ Auto-booking failed: ${bookErr.message}\n\nApplied:\n${applied.join("\n")}\n\nFill in the rest and click Book Now.`);
                                                            } finally {
                                                                setSubmitting(false);
                                                            }
                                                        } else {
                                                            setAiScheduleMessage(
                                                                applied.length > 0
                                                                    ? `✨ Applied:\n${applied.join("\n")}\n\nFill in the rest and click Book Now.`
                                                                    : "Could not extract scheduling details. Please fill in manually."
                                                            );
                                                        }
                                                    } else {
                                                        setAiScheduleMessage(data.raw || "Could not parse the request.");
                                                    }
                                                } catch (error) {
                                                    setAiScheduleMessage(error.message || "Scheduling failed.");
                                                } finally {
                                                    setAiScheduleLoading(false);
                                                }
                                            }}
                                        >
                                            {aiScheduleLoading ? "Analyzing..." : "AI Schedule"}
                                        </button>
                                        {aiScheduleMessage && (
                                            <div className="small text-muted mt-1" style={{ whiteSpace: "pre-line", lineHeight: 1.6 }}>{aiScheduleMessage}</div>
                                        )}

                                        {aiScheduleMessage && aiScheduleMessage.startsWith("Applied") && (
                                            <button
                                                type="button"
                                                className="btn btn-success btn-sm mt-2"
                                                disabled={submitting || !service || !preparer || !time || !day || !visitFormat || !customer.first_name || !customer.last_name || !customer.phone || !customer.email}
                                                onClick={async () => {
                                                    if (!window.confirm("Book this appointment now?")) return;
                                                    // Auto-book: submit directly with current form data
                                                    setSubmitting(true);
                                                    setBookingError("");
                                                    setBookingSuccess("");
                                                    try {
                                                        const response = await fetch(`${CRM_API_URL}/api/staff/appointments`, {
                                                            method: "POST",
                                                            headers: {
                                                                "Content-Type": "application/json",
                                                                Authorization: `Bearer ${localStorage.getItem("token")}`,
                                                            },
                                                            body: JSON.stringify({
                                                                ...customer,
                                                                service,
                                                                tax_preparer: preparer,
                                                                appointment_date: day,
                                                                appointment_time: time,
                                                                duration_minutes: duration,
                                                                visit_format: visitFormat,
                                                            }),
                                                        });
                                                        const data = await response.json().catch(() => ({}));
                                                        if (!response.ok) throw new Error(data.message || "Booking failed.");
                                                        setBookingSuccess("Appointment booked successfully!");
                                                        setAiScheduleMessage("");
                                                        // Refresh appointments
                                                        const token = localStorage.getItem("token");
                                                        if (token) {
                                                            fetch(`${CRM_API_URL}/api/staff/appointments`, {
                                                                headers: { Authorization: `Bearer ${token}` },
                                                            })
                                                                .then((r) => r.json())
                                                                .then((d) => { if (Array.isArray(d)) setAppointments(d); })
                                                                .catch(() => {});
                                                        }
                                                    } catch (error) {
                                                        setBookingError(error.message || "Booking failed.");
                                                    } finally {
                                                        setSubmitting(false);
                                                    }
                                                }}
                                            >
                                                {submitting ? "Booking..." : "Book Now"}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            <h2 className="mb-3">Book for {formatDate(day)}</h2>

                            {day < dateKey(new Date()) ? (
                                <p>
                                    Past appointments can be viewed, but new appointments
                                    must be booked for today or later.
                                </p>
                            ) : (
                                <>
                                    <div className="booking-filters">
                                        <label className="booking-filter">
                                            Service
                                            <select
                                                value={service}
                                                onChange={(event) =>
                                                    setService(event.target.value)
                                                }
                                            >
                                                <option value="">Select a service</option>
                                                <optgroup label="Appointments">
                                                    {SERVICES.map((item) => (
                                                        <option key={item} value={item}>
                                                            {item}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                                <optgroup label="Real Estate (DPS Realty)">
                                                    {REALTY_SERVICES.map((item) => (
                                                        <option key={item} value={item}>
                                                            {item}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            </select>
                                        </label>

                                        <label className="booking-filter">
                                            Appointment length
                                            <select
                                                value={duration}
                                                onChange={(event) =>
                                                    setDuration(Number(event.target.value))
                                                }
                                            >
                                                <option value={10}>10 minutes</option>
                                                <option value={15}>15 minutes</option>
                                                <option value={30}>30 minutes</option>
                                                <option value={60}>1 hour</option>
                                            </select>
                                        </label>

                                    {!isRealtyService && canViewAll && (
                                        <label className="booking-filter">
                                            Preparer
                                            <select
                                                value={preparer}
                                                onChange={(event) =>
                                                    setPreparer(event.target.value)
                                                }
                                            >
                                                <option value="">Choose a preparer</option>
                                                {PREPARERS.map((name) => (
                                                    <option key={name} value={name}>
                                                        {name}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                    {!isRealtyService && !canViewAll && (
                                        <div className="booking-filter">
                                            <span className="booking-filter-label">Preparer</span>
                                            {PREPARERS.includes(myPreparer) ? (
                                                <div className="booking-locked-value">
                                                    {myPreparer}
                                                </div>
                                            ) : (
                                                <p className="booking-filter-note">
                                                    Your account isn&apos;t linked to a preparer — ask an admin to update your staff profile before booking.
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    {isRealtyService && (
                                        <p className="booking-filter-note">
                                            Real Estate appointments are handled by DPS Realty.
                                        </p>
                                    )}

                                    <label className="booking-filter">
                                            How would you like to meet?
                                            <select
                                                value={visitFormat}
                                                onChange={(event) =>
                                                    setVisitFormat(event.target.value)
                                                }
                                            >
                                                <option value="">Select a visit format</option>
                                                <option value="in_person">In person</option>
                                                <option value="phone">Over the phone</option>
                                                <option value="virtual">Virtual/online</option>
                                            </select>
                                        </label>
                                    </div>

                                    {loadingSlots && <p>Loading available times...</p>}

                                    {bookingError && (
                                        <p className="booking-status error" role="alert">
                                            {bookingError}
                                        </p>
                                    )}

                                    {!loadingSlots &&
                                        !bookingError &&
                                        service &&
                                        (isRealtyService || preparer) &&
                                        slots.length === 0 && (
                                            <p>No available times for this date.</p>
                                        )}

                                    {!loadingSlots && !bookingError && service && (isRealtyService || preparer) ? (
                                        <div
                                            className="booking-time-grid"
                                            role="group"
                                            aria-label="Appointment times"
                                        >
                                            {displayTimes.map((slot) => {
                                                const available = slots.includes(slot);
                                                const selected = time === slot;

                                                return (
                                                    <button
                                                        key={slot}
                                                        type="button"
                                                        className={`booking-time-slot${
                                                            selected ? " selected" : ""
                                                        }`}
                                                        onClick={() => setTime(slot)}
                                                        disabled={!available}
                                                        aria-pressed={available ? selected : undefined}
                                                        aria-label={`${slot} Eastern Time, ${
                                                            available ? "available" : "unavailable"
                                                        }`}
                                                    >
                                                        {slot}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <p className="booking-times-message">
                                            {isRealtyService
                                                ? "Select a real estate service to see available times."
                                                : "Select a service and preparer to see available times."}
                                        </p>
                                    )}

                                    {time && (
                                        <>
                                            <p className="booking-selection-summary">
                                                {formatDate(day)} at {time} for{" "}
                                                {isRealtyService
                                                    ? `${service} (DPS Realty)`
                                                    : `${preparer} · ${duration} minutes`}
                                            </p>

                                            <div className="booking-contact-search mb-3">
                                                <label className="booking-field">
                                                    Find existing contact (optional)
                                                    <input
                                                        type="text"
                                                        placeholder="Search by name, phone, or email..."
                                                        value={contactSearch}
                                                        onChange={(e) => {
                                                            setContactSearch(e.target.value);
                                                            searchContacts(e.target.value);
                                                        }}
                                                    />
                                                </label>
                                                {contactSearching && <p className="booking-muted small">Searching...</p>}
                                                {contactResults.length > 0 && (
                                                    <div className="booking-contact-results">
                                                        {contactResults.map((c) => (
                                                            <button
                                                                key={c._id}
                                                                type="button"
                                                                className="booking-contact-result"
                                                                onClick={() => {
                                                                    setCustomer({
                                                                        first_name: c.firstName || "",
                                                                        last_name: c.lastName || "",
                                                                        phone: c.phone || "",
                                                                        email: c.email || "",
                                                                    });
                                                                    setContactSearch(`${c.firstName} ${c.lastName}`);
                                                                    setContactResults([]);
                                                                }}
                                                            >
                                                                <strong>{c.firstName} {c.lastName}</strong>
                                                                <span className="booking-muted small"> · {c.phone} {c.email ? `· ${c.email}` : ""}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            <form
                                                className="booking-customer-form"
                                                onSubmit={handleBooking}
                                            >
                                                {[
                                                    ["first_name", "First name", "text"],
                                                    ["last_name", "Last name", "text"],
                                                    ["phone", "Phone", "tel"],
                                                    ["email", "Email", "email"],
                                                ].map(([field, label, type]) => (
                                                    <label className="booking-field" key={field}>
                                                        {label}
                                                        <input
                                                            required
                                                            type={type}
                                                            value={customer[field]}
                                                            onChange={(event) =>
                                                                setCustomer((current) => ({
                                                                    ...current,
                                                                    [field]: event.target.value,
                                                                }))
                                                            }
                                                        />
                                                    </label>
                                                ))}

                                                <label className="booking-field">
                                                    Notes (optional)
                                                    <textarea
                                                        rows={2}
                                                        value={notes}
                                                        onChange={(event) => setNotes(event.target.value)}
                                                        placeholder="Add a note about this client..."
                                                    />
                                                    <div className="booking-note-suggestions">
                                                        {[
                                                            "Client needs follow-up on missing documents",
                                                            "First-time filer",
                                                            "Referred by existing client",
                                                            "Prefers phone contact",
                                                            "Has complex return - schedule extra time",
                                                        ].map((tip) => (
                                                            <button
                                                                key={tip}
                                                                type="button"
                                                                className="booking-note-chip"
                                                                onClick={() => setNotes((prev) => (prev ? prev + " " + tip : tip))}
                                                            >
                                                                {tip}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </label>

                                                <button
                                                    className="booking-submit"
                                                    type="submit"
                                                    disabled={submitting || loadingSlots}
                                                >
                                                    {submitting
                                                        ? "Booking..."
                                                        : "Book Appointment"}
                                                </button>
                                            </form>
                                        </>
                                    )}
                                </>
                            )}

                            {bookingSuccess && (
                                <p className="booking-status" role="status">
                                    {bookingSuccess}
                                </p>
                            )}

                            <div className="booking-block-section mt-4 pt-3 border-top">
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary btn-sm"
                                    onClick={() => setShowBlockForm((v) => !v)}
                                >
                                    {showBlockForm ? "Cancel" : "Mark Time Unavailable"}
                                </button>
                                <p className="booking-filter-note small text-muted mt-1 mb-2">
                                    Office use only — marks a preparer's time as
                                    unavailable (lunch, meetings, etc.) so clients
                                    can't book it. Not for cancelling appointments.
                                </p>
                                {showBlockForm && (
                                    <div className="booking-block-form mb-3 p-2 border rounded">
                                        <div className="booking-filters">
                                            <label className="booking-filter">
                                                Preparer
                                                <select value={blockPreparer} onChange={(e) => setBlockPreparer(e.target.value)}>
                                                    <option value="">Choose preparer</option>
                                                    {PREPARERS.map((name) => (
                                                        <option key={name} value={name}>{name}</option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="booking-filter">
                                                Time
                                                <select value={blockTime} onChange={(e) => setBlockTime(e.target.value)}>
                                                    <option value="">Select time</option>
                                                    {Array.from({ length: 28 }, (_, i) => {
                                                        const mins = 9 * 60 + i * 15;
                                                        const h = Math.floor(mins / 60);
                                                        const m = mins % 60;
                                                        const ampm = h >= 12 ? "PM" : "AM";
                                                        const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
                                                        return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
                                                    }).map((t) => (
                                                        <option key={t} value={t}>{t}</option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="booking-filter">
                                                Duration
                                                <select value={blockDuration} onChange={(e) => setBlockDuration(Number(e.target.value))}>
                                                    <option value={15}>15 min</option>
                                                    <option value={30}>30 min</option>
                                                    <option value={60}>1 hour</option>
                                                </select>
                                            </label>
                                            <label className="booking-filter">
                                                Reason
                                                <input
                                                    type="text"
                                                    placeholder="e.g. Lunch, Meeting"
                                                    value={blockReason}
                                                    onChange={(e) => setBlockReason(e.target.value)}
                                                />
                                            </label>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            disabled={blocking || !blockPreparer || !blockTime}
                                            onClick={async () => {
                                                setBlocking(true);
                                                try {
                                                    const token = localStorage.getItem("token");
                                                    const response = await fetch(
                                                        `${CRM_API_URL}/api/staff/appointments/block`,
                                                        {
                                                            method: "POST",
                                                            headers: {
                                                                "Content-Type": "application/json",
                                                                Authorization: `Bearer ${token}`,
                                                            },
                                                            body: JSON.stringify({
                                                                tax_preparer: blockPreparer,
                                                                appointment_date: day,
                                                                appointment_time: blockTime,
                                                                duration_minutes: blockDuration,
                                                                reason: blockReason || "Unavailable",
                                                            }),
                                                        }
                                                    );
                                                    const data = await response.json().catch(() => ({}));
                                                    if (!response.ok) throw new Error(data.message || "Could not mark time unavailable.");
                                                    setBlockTime("");
                                                    setBlockReason("");
                                                    setShowBlockForm(false);
                                                    const r = await fetch(`${CRM_API_URL}/api/staff/appointments`, {
                                                        headers: { Authorization: `Bearer ${token}` },
                                                    });
                                                    const d = await r.json().catch(() => ({}));
                                                    if (Array.isArray(d)) setAppointments(d);
                                                } catch (error) {
                                                    alert(error.message || "Could not mark time unavailable.");
                                                } finally {
                                                    setBlocking(false);
                                                }
                                            }}
                                        >
                                            {blocking ? "Saving..." : "Mark Unavailable"}
                                        </button>
                                    </div>
                                )}
                            </div>
                            </>
                        </div>
                    </aside>
                    )}
                </div>

                <section className="booking-panel">
                    <div className="booking-list-heading">
                        <h2>
                            {showAll
                                ? "All Appointments"
                                : `Appointments on ${formatDate(day)}`}
                        </h2>

                        <button
                            type="button"
                            onClick={() => setShowAll((current) => !current)}
                        >
                            {showAll ? "Selected Day" : "All Appointments"}
                        </button>
                    </div>

                    {editSuccess && (
                        <p className="booking-status" role="status">
                            {editSuccess}
                        </p>
                    )}
                    {cancelMessage && (
                        <p className="booking-status" role="status">
                            {cancelMessage}
                        </p>
                    )}
                    {cancelError && (
                        <p className="booking-status error" role="alert">
                            {cancelError}
                        </p>
                    )}
                    {contactMessage && (
                        <p className="booking-status" role="status">
                            {contactMessage}
                        </p>
                    )}
                    {contactError && (
                        <p className="booking-status error" role="alert">
                            {contactError}
                        </p>
                    )}

                    {visibleAppointments.length === 0 && !appointmentsError && (
                        <p>No active appointments shown.</p>
                    )}

                    <div className="booking-actions">
                        <button
                            type="button"
                            disabled={selectedAppointmentIds.length === 0}
                            onClick={() =>
                                openCampaignDraft(selectedAppointmentIds)
                            }
                        >
                            Create Group Campaign ({selectedAppointmentIds.length})
                        </button>
                    </div>

                    {visibleAppointments.map((appointment) => (
                        <article
                            className="booking-appointment booking-list-item"
                            key={appointment.id}
                        >
                            <div>
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={selectedAppointmentIds.includes(
                                            appointment.id
                                        )}
                                        onChange={(event) =>
                                            setSelectedAppointmentIds((current) =>
                                                event.target.checked
                                                    ? [...current, appointment.id]
                                                    : current.filter(
                                                        (id) => id !== appointment.id
                                                    )
                                            )
                                        }
                                        aria-label={`Select appointment for ${appointment.first_name} ${appointment.last_name}`}
                                    />
                                </label>

                                <button
                                    type="button"
                                    className="booking-list-open"
                                    onClick={() => openAppointment(appointment)}
                                >
                                    <strong>
                                        {formatDate(appointment.appointment_date)} at{" "}
                                        {appointment.appointment_time}
                                    </strong>
                                    {" · "}
                                    {appointment.first_name} {appointment.last_name}
                                </button>

                                <p>
                                    {appointment.service} ·{" "}
                                    {appointment.tax_preparer} ·{" "}
                                    {appointment.duration_minutes ?? 30} minutes
                                </p>
                                <p>
                                    Visit: {visitLabel(appointment.visit_format)}
                                </p>
                            </div>

                            {renderAppointmentActions(appointment)}
                        </article>
                    ))}

                    {editing && (
                        <form
                            className="booking-edit-form"
                            ref={editFormRef}
                            onSubmit={saveEdit}
                        >
                            <h3>
                                Edit {editing.first_name} {editing.last_name}
                            </h3>

                            <label className="booking-field">
                                Service
                                <select
                                    value={editing.service}
                                    onChange={(event) =>
                                        setEditing({
                                            ...editing,
                                            service: event.target.value,
                                        })
                                    }
                                >
                                    {(editing.bookingType === "realty" || REALTY_SERVICES.includes(editing.service)
                                        ? REALTY_SERVICES
                                        : SERVICES
                                    ).map((item) => (
                                        <option key={item} value={item}>
                                            {item}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="booking-field">
                                Preparer
                                {editing.bookingType === "realty" || REALTY_SERVICES.includes(editing.service) ? (
                                    <input value={REALTY_PREPARER} readOnly disabled />
                                ) : (
                                    <select
                                        value={editing.tax_preparer}
                                        onChange={(event) =>
                                            setEditing({
                                                ...editing,
                                                tax_preparer: event.target.value,
                                            })
                                        }
                                    >
                                        {PREPARERS.map((name) => (
                                            <option key={name} value={name}>
                                                {name}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </label>

                            <label className="booking-field">
                                Date and time
                                <input
                                    required
                                    type="datetime-local"
                                    step="60"
                                    value={
                                        editing.appointment_date &&
                                            editing.appointment_time
                                            ? `${editing.appointment_date}T${timeToInput(
                                                editing.appointment_time
                                            )}`
                                            : ""
                                    }
                                    onChange={(event) => {
                                        if (!event.target.value) return;

                                        const [newDate, newTime] =
                                            event.target.value.split("T");

                                        setEditing({
                                            ...editing,
                                            appointment_date: newDate,
                                            appointment_time: inputToTime(newTime),
                                        });
                                    }}
                                />
                            </label>
                            <label className="booking-field">
                                Visit format
                                <select
                                    value={editing.visit_format || ""}
                                    onChange={(event) =>
                                        setEditing({
                                            ...editing,
                                            visit_format: event.target.value,
                                        })
                                    }
                                >
                                    <option value="">Not specified</option>
                                    <option value="in_person">In person</option>
                                    <option value="phone">Over the phone</option>
                                    <option value="virtual">Virtual/online</option>
                                </select>
                            </label>

                            <label className="booking-field">
                                Client comments / appointment notes
                                <textarea
                                    value={editing.message || ""}
                                    onChange={(event) =>
                                        setEditing({ ...editing, message: event.target.value })
                                    }
                                    rows={3}
                                />
                            </label>


                            <label className="booking-field">
                                Appointment length
                                <select
                                    value={editing.duration_minutes ?? 30}
                                    onChange={(event) =>
                                        setEditing({
                                            ...editing,
                                            duration_minutes: Number(
                                                event.target.value
                                            ),
                                        })
                                    }
                                >
                                    <option value={10}>10 minutes</option>
                                    <option value={15}>15 minutes</option>
                                    <option value={30}>30 minutes</option>
                                    <option value={60}>1 hour</option>
                                    <option value={90}>90 minutes</option>
                                    <option value={120}>2 hours</option>
                                </select>
                            </label>

                            {editError && (
                                <p className="booking-status error" role="alert">
                                    {editError}
                                </p>
                            )}

                            <div className="booking-actions">
                                <button
                                    className="booking-submit"
                                    type="submit"
                                    disabled={savingEdit}
                                >
                                    {savingEdit ? "Saving..." : "Save Changes"}
                                </button>

                                <button
                                    type="button"
                                    disabled={savingEdit}
                                    onClick={() => setEditing(null)}
                                >
                                    Close
                                </button>
                            </div>
                        </form>
                    )}
                </section>
            </main>
        </AppLayout>
    );
}
