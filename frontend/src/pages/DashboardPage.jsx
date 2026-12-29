import { Row, Col, Alert, Card, ListGroup, Badge, Button, Form } from "react-bootstrap";
import { Link, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import StatsCards from "../components/StatsCards";
import {
    FaUsers,
    FaEnvelope,
    FaBullhorn,
    FaFileAlt,
} from "react-icons/fa";

import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
} from "recharts";
import { useEffect, useState } from "react";
import { createContact, createCampaign, getSmartFollowUps, getRevenueInsights, fetchDripCampaigns, fetchVoiceCalls } from "../api/api";
import { FaCalendarCheck } from "react-icons/fa";


function formatActivityDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

const PREPARER_COLORS = {
    "Pierre Polidor": { bg: "#eff6ff", text: "#1e40af", dot: "#2563eb" },
    "Dalia Pierre": { bg: "#f5f0ff", text: "#6b21a8", dot: "#9333ea" },
    "Severe Jacquet": { bg: "#ecfdf5", text: "#065f46", dot: "#059669" },
    "Jean P Cifrant": { bg: "#fff7ed", text: "#9a3412", dot: "#ea580c" },
    "Ricot Casimir": { bg: "#fdf2f8", text: "#9d174d", dot: "#db2777" },
};

function DashboardPage({
    theme,
    onToggleTheme,
    alert,
    contacts,
    messages,
    templates,
    campaigns,
    emails = [],
    onDeleteMessage,
    onDeleteEmail,
    onRefreshActivity,
}) {
    const recentMessages = [...messages]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5);

    const recentCampaigns = [...campaigns]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5);

    const recentEmails = [...emails]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 5);

    const contactsMissingEmail = contacts.filter(contact => !contact.email).length;
    const draftCampaigns = campaigns.filter(campaign => campaign.status === "draft").length;
    const newSignups = contacts.filter((contact) => {
        const tags = String(contact.tags || "");
        if (!tags.includes("DPS Client")) return false;
        const created = new Date(contact.createdAt);
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        return created >= sevenDaysAgo;
    });
const [appointments, setAppointments] = useState([]);
    const [bookingError, setBookingError] = useState("");
    const navigate = useNavigate();
    const [actionStatus, setActionStatus] = useState({});
    const [followUps, setFollowUps] = useState([]);
    const [loadingFollowUps, setLoadingFollowUps] = useState(false);
    const [calls, setCalls] = useState([]);

    useEffect(() => {
        fetchDripCampaigns().then((d) => setDripCampaigns(Array.isArray(d) ? d : [])).catch(() => {});
        fetchVoiceCalls().then((d) => setCalls(Array.isArray(d) ? d : [])).catch(() => {});
    }, []);
    const [revenueInsights, setRevenueInsights] = useState([]);
    const [loadingInsights, setLoadingInsights] = useState(false);
    const [dripCampaigns, setDripCampaigns] = useState([]);
    const [selectedMessageIds, setSelectedMessageIds] = useState([]);
    const [selectedEmailIds, setSelectedEmailIds] = useState([]);
    const [refreshingActivity, setRefreshingActivity] = useState(false);

    async function refreshActivity() {
        if (!onRefreshActivity || refreshingActivity) return;
        setRefreshingActivity(true);
        try {
            await onRefreshActivity();
        } finally {
            setRefreshingActivity(false);
        }
    }

    async function handleDeleteRecentMessage(msg) {
        if (!onDeleteMessage) return;
        if (!window.confirm("Are you sure you want to delete this message?")) return;
        try {
            await onDeleteMessage(msg._id);
            setSelectedMessageIds((current) => current.filter((id) => id !== msg._id));
        } catch (error) {
            // handler already alerts
        }
    }

    async function handleDeleteRecentEmail(email) {
        if (!onDeleteEmail) return;
        if (!window.confirm("Are you sure you want to delete this email?")) return;
        try {
            await onDeleteEmail(email._id);
            setSelectedEmailIds((current) => current.filter((id) => id !== email._id));
        } catch (error) {
            // handler already alerts
        }
    }

    async function handleBulkDeleteMessages() {
        if (selectedMessageIds.length === 0) return;
        if (!window.confirm(`Delete ${selectedMessageIds.length} selected message(s)?`)) return;
        for (const id of selectedMessageIds) {
            try {
                await onDeleteMessage?.(id);
            } catch (error) {
                // continue
            }
        }
        setSelectedMessageIds([]);
    }

    async function handleBulkDeleteEmails() {
        if (selectedEmailIds.length === 0) return;
        if (!window.confirm(`Delete ${selectedEmailIds.length} selected email(s)?`)) return;
        for (const id of selectedEmailIds) {
            try {
                await onDeleteEmail?.(id);
            } catch (error) {
                // continue
            }
        }
        setSelectedEmailIds([]);
    }

    const activityByDay = {};

[...messages, ...emails].forEach((item) => {
  if (!item.createdAt) return;
  const day = new Date(item.createdAt).toLocaleDateString("en-CA");
  activityByDay[day] ??= { day, outreach: 0, bookings: 0 };
  activityByDay[day].outreach += 1;
});

appointments
  .filter((item) => ["booked", "confirmed"].includes(item.status))
  .forEach((item) => {
    const day = item.appointment_date;
    activityByDay[day] ??= { day, outreach: 0, bookings: 0 };
    activityByDay[day].bookings += 1;
  });

const activityRows = Object.values(activityByDay).sort((a, b) =>
  a.day.localeCompare(b.day)
);


    
    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) return;

        fetch(`${import.meta.env.VITE_API_URL}/api/staff/appointments`, {
            headers: { Authorization: `Bearer ${token}` },
        })
            .then(async (response) => {
                if (!response.ok) throw new Error("Could not load appointments.");
                return response.json();
            })
            .then((data) => setAppointments(Array.isArray(data) ? data : []))
            .catch((error) => setBookingError(error.message));
    }, []);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) return;
        setLoadingFollowUps(true);
        getSmartFollowUps({
            contacts,
            messages,
            emails,
            calls,
            appointments: [],
        })
            .then((data) => setFollowUps(Array.isArray(data?.suggestions) ? data.suggestions : []))
            .catch(() => setFollowUps([]))
            .finally(() => setLoadingFollowUps(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contacts, messages, emails, calls]);

    useEffect(() => {
        const token = localStorage.getItem("token");
        if (!token) return;
        setLoadingInsights(true);
        getRevenueInsights({ appointments, contacts, campaigns, emails })
            .then((data) => setRevenueInsights(Array.isArray(data?.insights) ? data.insights : []))
            .catch(() => setRevenueInsights([]))
            .finally(() => setLoadingInsights(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appointments, contacts, campaigns, emails]);

    const today = new Date();
    const todayKey = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
    ].join("-");

    const todaysAppointments = appointments.filter(
        (appointment) =>
            appointment.appointment_date === todayKey &&
            ["booked", "confirmed"].includes(appointment.status)
    );

    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay());
    const weekKeys = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        return [
            d.getFullYear(),
            String(d.getMonth() + 1).padStart(2, "0"),
            String(d.getDate()).padStart(2, "0"),
        ].join("-");
    });

    const weekAppointments = appointments
        .filter(
            (a) =>
                weekKeys.includes(a.appointment_date) &&
                ["booked", "confirmed"].includes(a.status)
        )
        .sort((a, b) => {
            const dayDiff = weekKeys.indexOf(a.appointment_date) - weekKeys.indexOf(b.appointment_date);
            if (dayDiff !== 0) return dayDiff;
            return String(a.appointment_time).localeCompare(String(b.appointment_time));
        });



    async function saveContactFromBooking(appt) {
        setActionStatus((prev) => ({ ...prev, [appt.id]: "Saving contact..." }));
        try {
            const result = await createContact({
                firstName: appt.first_name,
                lastName: appt.last_name,
                phone: String(appt.phone || "").replace(/\D/g, ""),
                email: appt.email || "",
                tags: "DPS Website",
                notes: appt.message || "",
            });
            if (result?.error) throw new Error(result.error);
            setActionStatus((prev) => ({ ...prev, [appt.id]: "Contact saved." }));
        } catch (err) {
            setActionStatus((prev) => ({ ...prev, [appt.id]: err.message || "Could not save contact." }));
        }
    }

    async function createCampaignFromBooking(appt) {
        setActionStatus((prev) => ({ ...prev, [appt.id]: "Creating campaign..." }));
        try {
            const contactResult = await createContact({
                firstName: appt.first_name,
                lastName: appt.last_name,
                phone: String(appt.phone || "").replace(/\D/g, ""),
                email: appt.email || "",
                tags: "DPS Website",
                notes: appt.message || "",
            });
            if (contactResult?.error) throw new Error(contactResult.error);
            const contactId = contactResult?._id || contactResult?.id;
            if (!contactId) throw new Error("Contact was not created.");
            const campResult = await createCampaign({
                name: `DPS website - ${appt.first_name} ${appt.last_name}`,
                body: appt.message || "Follow up on your DPS appointment request.",
                subject: "DPS follow-up",
                type: "sms",
                contactIds: [contactId],
            });
            if (campResult?.error) throw new Error(campResult.error);
            setActionStatus((prev) => ({ ...prev, [appt.id]: "Campaign created." }));
        } catch (err) {
            setActionStatus((prev) => ({ ...prev, [appt.id]: err.message || "Could not create campaign." }));
        }
    }

    function bookFromBooking(appt) {
        navigate("/booking", {
            state: {
                customer: {
                    first_name: appt.first_name,
                    last_name: appt.last_name,
                    phone: appt.phone,
                    email: appt.email,
                },
            },
        });
    }

    async function deleteBookingMessage(appt) {
        if (!window.confirm("Are you sure you want to delete this message?")) return;
        setActionStatus((prev) => ({ ...prev, [appt.id]: "Deleting..." }));
        try {
            const token = localStorage.getItem("token");
            const response = await fetch(
                `${import.meta.env.VITE_API_URL}/api/staff/booking-messages/${encodeURIComponent(appt.id)}`,
                {
                    method: "DELETE",
                    headers: { Authorization: `Bearer ${token}` },
                }
            );
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.message || "Could not delete the message.");
            }
            setAppointments((prev) =>
                prev.map((a) =>
                    a.id === appt.id ? { ...a, message: "" } : a
                )
            );
            setActionStatus((prev) => ({ ...prev, [appt.id]: "Message deleted." }));
        } catch (err) {
            setActionStatus((prev) => ({ ...prev, [appt.id]: err.message || "Could not delete." }));
        }
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <div className="dashboard-page-tight">
            <div className="crm-welcome-hero">
                <div className="crm-welcome-hero__text">
                    <p className="crm-dash-eyebrow">DPS Command Center</p>
                    <h1>Welcome to DPS CRM</h1>
                    <p>Your command center for contacts, bookings, campaigns, and client communication.</p>
                    <div className="crm-dash-badges">
                        <span className="crm-dash-badge">
                            <FaCalendarCheck aria-hidden="true" /> Bookings
                        </span>
                        <span className="crm-dash-badge">
                            <FaUsers aria-hidden="true" /> Contacts
                        </span>
                        <span className="crm-dash-badge">
                            <FaBullhorn aria-hidden="true" /> Campaigns
                        </span>
                        <span className="crm-dash-badge">
                            <FaEnvelope aria-hidden="true" /> Outreach
                        </span>
                    </div>
                </div>
                <div className="crm-welcome-hero__actions">
                    <Button variant="light" size="sm" onClick={() => navigate("/contacts")}>Contacts</Button>
                    <Button variant="light" size="sm" onClick={() => navigate("/booking")}>Booking</Button>
                    <Button variant="light" size="sm" onClick={() => navigate("/campaigns")}>Text Blasts</Button>
                    <Button variant="light" size="sm" onClick={() => navigate("/drip-campaigns")}>Drip Campaigns</Button>
                </div>
            </div>
            <PageHeader
                title="Dashboard"
                subtitle="Overview of contacts, templates, messages, campaigns, and emails."
            />
            {newSignups.length > 0 && (
                <Alert variant="info" className="mb-3">
                    <strong>{newSignups.length} new client{newSignups.length !== 1 ? "s" : ""} signed up</strong> in the last 7 days.
                    {" "}
                    <Link to="/contacts" className="alert-link">
                        View contacts →
                    </Link>
                </Alert>
            )}
            <Card className="crm-card border-0 mb-4" data-tour="dashboard-appointments">
                <Card.Body className="d-flex justify-content-between align-items-center flex-wrap gap-3">
                    <div>
                        <h3 className="mb-1">
                            <FaCalendarCheck className="me-2" />
                            Today’s Appointments
                        </h3>
                        <p className="mb-0">
                            {bookingError || `${todaysAppointments.length} scheduled today`}
                        </p>
                    </div>
                    <Button as={Link} to="/booking" variant="success">
                        View Calendar
                    </Button>
                </Card.Body>
            </Card>

            <Card className="crm-card border-0 mb-4" data-tour="dashboard-week">
                <Card.Body>
                    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                        <h3 className="mb-0">
                            <FaCalendarCheck className="me-2" />
                            This Week's Bookings
                        </h3>
                        <Button as={Link} to="/booking" size="sm" variant="outline-primary">
                            Open Calendar
                        </Button>
                    </div>
                    {weekAppointments.length === 0 ? (
                        <p className="mb-0 text-muted">No bookings scheduled this week.</p>
                    ) : (
                        <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                            <div style={{ overflowX: "auto" }}>
                                <table className="jat-table">
                                    <thead>
                                        <tr>
                                            <th>Client</th>
                                            <th>Service</th>
                                            <th>Preparer</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {weekAppointments.map((a) => {
                                            const color =
                                                PREPARER_COLORS[a.tax_preparer] || {
                                                    bg: "#f1f5f9",
                                                    text: "#334155",
                                                    dot: "#94a3b8",
                                                };
                                            return (
                                                <tr key={a.id}>
                                                    <td>
                                                        <div className="jat-cell-main">
                                                            <strong>
                                                                {a.first_name} {a.last_name}
                                                            </strong>
                                                            <span className="jat-sub">
                                                                {a.appointment_date} · {a.appointment_time}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <div className="jat-cell-main">
                                                            <strong>{a.service}</strong>
                                                            <span className="jat-sub">
                                                                {a.duration_minutes ?? 30} min
                                                                {a.message ? ` · 💬 ${a.message}` : ""}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <span
                                                            className="jat-pill"
                                                            style={{ background: color.bg, color: color.text }}
                                                        >
                                                            {a.tax_preparer || "Unassigned"}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span className="jat-pill jat-pill-teal">
                                                            {a.status || "booked"}
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </Card.Body>
            </Card>

            {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}

            <StatsCards
                contacts={contacts}
                messages={messages}
                campaigns={campaigns}
                emails={emails}
                dripCampaigns={dripCampaigns}
            />

            <Row className="g-4 section-spacer">
                <Col lg={8}>
                    <Card className="crm-card analytics-mini-panel border-0">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>Communications &amp; Scheduled Appointments</span>
                            <Button as={Link} to="/analytics" size="sm" variant="outline-primary">
                                View Full Analytics
                            </Button>
                        </Card.Header>

                        <Card.Body style={{ height: "300px" }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={activityRows}>
                                    <defs>
                                        <linearGradient id="dashboardActivityFill" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0.03} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="day" />
                                    <YAxis allowDecimals={false} />
                                    <Tooltip />
                                    <Area
  type="monotone"
  dataKey="outreach"
  name="SMS & Email"
  stroke="#2563eb"
  fill="#bfdbfe"
  strokeWidth={3}
/>
<Area
  type="monotone"
  dataKey="bookings"
  name="Scheduled Appointments"
  stroke="#0f766e"
  fill="#99f6e4"
  strokeWidth={3}
/>

                                </AreaChart>
                            </ResponsiveContainer>
                        </Card.Body>
                    </Card>
                </Col>

                <Col lg={4}>
                    <Row className="g-4">
                        <Col md={12}>
                            <Card className="crm-card panel-actions border-0" data-tour="dashboard-quick-actions">
                                <Card.Header className="card-header-clean">
                                    Quick Actions
                                </Card.Header>
                                <Card.Body className="d-grid gap-2">
                                    <Form.Select
                                        value=""
                                        onChange={(e) => {
                                            const target = e.target.value;
                                            if (target) navigate(target);
                                        }}
                                    >
                                        <option value="">Quick Actions...</option>
                                        <option value="/contacts">Manage Contacts</option>
                                        <option value="/emails">Send Email</option>
                                        <option value="/templates">Manage Templates</option>
                                        <option value="/campaigns">Create Campaign</option>
                                        <option value="/booking">Book Appointment</option>
                                    </Form.Select>
                                </Card.Body>
                            </Card>
                        </Col>

                        <Col md={12}>
                            <Card className="crm-card panel-tasks border-0">
                                <Card.Header className="card-header-clean">
                                    Tasks & Follow-Ups
                                </Card.Header>
                                <ListGroup variant="flush">
                                    <ListGroup.Item>
                                        Draft campaigns pending review: <strong>{draftCampaigns}</strong>
                                    </ListGroup.Item>
                                    <ListGroup.Item>
                                        Contacts missing email: <strong>{contactsMissingEmail}</strong>
                                    </ListGroup.Item>
                                    <ListGroup.Item>
                                        Review recent outreach and follow up with inactive leads.
                                    </ListGroup.Item>
                                </ListGroup>
                            </Card>
                        </Col>
                    </Row>
                </Col>
            </Row>

            <Row className="g-4 section-spacer">
                <Col md={12}>
                    <Card className="crm-card border-0" data-tour="dashboard-followups">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>✨ AI Follow-Up Suggestions</span>
                            <Button
                                size="sm"
                                variant="outline-primary"
                                disabled={loadingFollowUps}
                                onClick={() => {
                                    setLoadingFollowUps(true);
                                    getSmartFollowUps({ contacts, messages, emails, calls, appointments })
                                        .then((data) => setFollowUps(Array.isArray(data?.suggestions) ? data.suggestions : []))
                                        .catch(() => setFollowUps([]))
                                        .finally(() => setLoadingFollowUps(false));
                                }}
                            >
                                {loadingFollowUps ? "Analyzing..." : "Refresh"}
                            </Button>
                        </Card.Header>
                        <Card.Body>
                            {loadingFollowUps ? (
                                <p className="text-muted mb-0">Analyzing contacts...</p>
                            ) : followUps.length === 0 ? (
                                <p className="text-muted mb-0">No follow-up suggestions right now.</p>
                            ) : (
                                <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                                    <div style={{ overflowX: "auto" }}>
                                        <table className="jat-table">
                                            <thead>
                                                <tr>
                                                    <th>Contact</th>
                                                    <th>Reason</th>
                                                    <th>Suggested Action</th>
                                                    <th>Priority</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {followUps.map((s, idx) => (
                                                    <tr key={idx}>
                                                        <td>
                                                            <strong>{s.contactName}</strong>
                                                        </td>
                                                        <td className="jat-sub">{s.reason}</td>
                                                        <td>{s.suggestedAction}</td>
                                                        <td>
                                                            <span className={`jat-pill jat-pill-${s.priority === "high" ? "red" : s.priority === "medium" ? "amber" : "gray"}`}>
                                                                {s.priority}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </Card.Body>
                    </Card>
                </Col>
            </Row>

            <Row className="g-4 section-spacer">
                <Col md={12}>
                    <Card className="crm-card border-0" data-tour="dashboard-insights">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>📊 AI Revenue Insights</span>
                            <Button
                                size="sm"
                                variant="outline-primary"
                                disabled={loadingInsights}
                                onClick={() => {
                                    setLoadingInsights(true);
                                    getRevenueInsights({ appointments, contacts, campaigns, emails })
                                        .then((data) => setRevenueInsights(Array.isArray(data?.insights) ? data.insights : []))
                                        .catch(() => setRevenueInsights([]))
                                        .finally(() => setLoadingInsights(false));
                                }}
                            >
                                {loadingInsights ? "Analyzing..." : "Refresh"}
                            </Button>
                        </Card.Header>
                        <Card.Body>
                            {loadingInsights ? (
                                <p className="text-muted mb-0">Analyzing data...</p>
                            ) : revenueInsights.length === 0 ? (
                                <p className="text-muted mb-0">No insights available yet.</p>
                            ) : (
                                <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                                    <div style={{ overflowX: "auto" }}>
                                        <table className="jat-table">
                                            <thead>
                                                <tr>
                                                    <th>Insight</th>
                                                    <th>Details</th>
                                                    <th>Recommendation</th>
                                                    <th>Priority</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {revenueInsights.map((insight, idx) => (
                                                    <tr key={idx}>
                                                        <td>
                                                            <strong>{insight.title}</strong>
                                                        </td>
                                                        <td>{insight.insight}</td>
                                                        <td className="jat-sub">💡 {insight.recommendation}</td>
                                                        <td>
                                                            <span className={`jat-pill jat-pill-${insight.priority === "high" ? "red" : insight.priority === "medium" ? "amber" : "gray"}`}>
                                                                {insight.priority}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </Card.Body>
                    </Card>
                </Col>
            </Row>

            <Row className="g-4 section-spacer">
                <Col md={6}>
                    <Card className="crm-card panel-messages border-0" data-tour="dashboard-messages">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center gap-2 flex-wrap">
                            <span>Recent Messages</span>
                            <div className="d-flex gap-2 flex-wrap">
                                {selectedMessageIds.length > 0 && (
                                    <Button
                                        size="sm"
                                        variant="danger"
                                        onClick={handleBulkDeleteMessages}
                                    >
                                        Delete selected ({selectedMessageIds.length})
                                    </Button>
                                )}
                                <Button as={Link} to="/messages" size="sm" variant="outline-primary">
                                    View all
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline-secondary"
                                    onClick={refreshActivity}
                                    disabled={refreshingActivity}
                                >
                                    {refreshingActivity ? "Refreshing..." : "Refresh"}
                                </Button>
                            </div>
                        </Card.Header>
                        <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                            <div style={{ overflowX: "auto" }}>
                                <table className="jat-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: 32 }}></th>
                                            <th>Contact</th>
                                            <th>Message</th>
                                            <th>When</th>
                                            <th></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentMessages.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="jat-empty">No recent messages yet.</td>
                                            </tr>
                                        ) : (
                                            recentMessages.map(msg => (
                                                <tr key={msg._id}>
                                                    <td>
                                                        <Form.Check
                                                            type="checkbox"
                                                            checked={selectedMessageIds.includes(msg._id)}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setSelectedMessageIds((prev) => [...prev, msg._id]);
                                                                } else {
                                                                    setSelectedMessageIds((prev) =>
                                                                        prev.filter((id) => id !== msg._id)
                                                                    );
                                                                }
                                                            }}
                                                        />
                                                    </td>
                                                    <td>
                                                        <strong>
                                                            {msg.contactId?.firstName
                                                                ? `${msg.contactId.firstName} ${msg.contactId.lastName || ""}`
                                                                : msg.toPhone || msg.fromPhone}
                                                        </strong>
                                                        <span className="jat-sub">{msg.direction}</span>
                                                    </td>
                                                    <td style={{ overflowWrap: "anywhere" }}>{msg.body}</td>
                                                    <td className="jat-date">{formatActivityDate(msg.createdAt)}</td>
                                                    <td>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-danger"
                                                            className="py-0 px-2"
                                                            onClick={() => handleDeleteRecentMessage(msg)}
                                                            title="Delete"
                                                        >
                                                            ×
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </Card>
                </Col>

                <Col md={6}>
                    <Card className="crm-card panel-emails border-0">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center gap-2 flex-wrap">
                            <span>Recent Emails</span>
                            <div className="d-flex gap-2 flex-wrap">
                                {selectedEmailIds.length > 0 && (
                                    <Button
                                        size="sm"
                                        variant="danger"
                                        onClick={handleBulkDeleteEmails}
                                    >
                                        Delete selected ({selectedEmailIds.length})
                                    </Button>
                                )}
                                <Button as={Link} to="/emails" size="sm" variant="outline-primary">
                                    View all
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline-secondary"
                                    onClick={refreshActivity}
                                    disabled={refreshingActivity}
                                >
                                    {refreshingActivity ? "Refreshing..." : "Refresh"}
                                </Button>
                            </div>
                        </Card.Header>
                        <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                            <div style={{ overflowX: "auto" }}>
                                <table className="jat-table">
                                    <thead>
                                        <tr>
                                            <th style={{ width: 32 }}></th>
                                            <th>To</th>
                                            <th>Subject</th>
                                            <th>When</th>
                                            <th></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentEmails.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="jat-empty">No recent emails yet.</td>
                                            </tr>
                                        ) : (
                                            recentEmails.map(email => (
                                                <tr key={email._id}>
                                                    <td>
                                                        <Form.Check
                                                            type="checkbox"
                                                            checked={selectedEmailIds.includes(email._id)}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setSelectedEmailIds((prev) => [...prev, email._id]);
                                                                } else {
                                                                    setSelectedEmailIds((prev) =>
                                                                        prev.filter((id) => id !== email._id)
                                                                    );
                                                                }
                                                            }}
                                                        />
                                                    </td>
                                                    <td>
                                                        <strong>{email.toEmail}</strong>
                                                    </td>
                                                    <td>{email.subject}</td>
                                                    <td className="jat-date">{formatActivityDate(email.createdAt)}</td>
                                                    <td>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-danger"
                                                            className="py-0 px-2"
                                                            onClick={() => handleDeleteRecentEmail(email)}
                                                            title="Delete"
                                                        >
                                                            ×
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </Card>
                </Col>
            </Row>

            <Row className="g-4 section-spacer">
                <Col md={12}>
                    <Card className="crm-card panel-booking-notes border-0">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>Front-Page Booking Messages</span>
                            <Button as={Link} to="/booking" size="sm" variant="outline-primary">
                                Open Calendar
                            </Button>
                        </Card.Header>
                        {appointments.filter((a) => a.message).length === 0 ? (
                            <p className="text-muted mb-0 p-3">No messages from website bookings yet.</p>
                        ) : (
                            <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                                <div style={{ overflowX: "auto" }}>
                                    <table className="jat-table">
                                        <thead>
                                            <tr>
                                                <th>From</th>
                                                <th>Message</th>
                                                <th>Preparer</th>
                                                <th>When</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {appointments
                                                .filter((a) => a.message)
                                                .sort(
                                                    (a, b) =>
                                                        new Date(b.created_at || b.appointment_date) -
                                                        new Date(a.created_at || a.appointment_date)
                                                )
                                                .slice(0, 10)
                                                .map((a) => (
                                                    <tr key={a.id}>
                                                        <td>
                                                            <div className="jat-cell-main">
                                                                <strong>
                                                                    {a.first_name} {a.last_name}
                                                                </strong>
                                                                <span className="jat-sub">
                                                                    {a.service}
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td style={{ maxWidth: 320 }}>
                                                            {a.message}
                                                            {actionStatus[a.id] && (
                                                                <span className="jat-sub">{actionStatus[a.id]}</span>
                                                            )}
                                                        </td>
                                                        <td>
                                                            {a.tax_preparer ? (
                                                                <span className="jat-pill jat-pill-purple">
                                                                    {a.tax_preparer}
                                                                </span>
                                                            ) : (
                                                                <span className="jat-date">—</span>
                                                            )}
                                                        </td>
                                                        <td className="jat-date">
                                                            {a.appointment_date} · {a.appointment_time}
                                                        </td>
                                                        <td>
                                                            <div className="jat-actions">
                                                                <Button size="sm" variant="outline-primary" onClick={() => saveContactFromBooking(a)}>
                                                                    Save Contact
                                                                </Button>
                                                                <Button size="sm" variant="outline-success" onClick={() => createCampaignFromBooking(a)}>
                                                                    Campaign
                                                                </Button>
                                                                <Button size="sm" variant="outline-dark" onClick={() => bookFromBooking(a)}>
                                                                    Book
                                                                </Button>
                                                                <Button size="sm" variant="outline-danger" onClick={() => deleteBookingMessage(a)}>
                                                                    Delete
                                                                </Button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </Card>
                </Col>
            </Row>

            </div>
        </AppLayout>
    );
}

export default DashboardPage;
