import { useEffect, useState } from "react";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { Alert, Button, Card, Form } from "react-bootstrap";
import {
    createSmsSuppression,
    deleteSmsSuppression,
    downloadSmsSuppressions,
    fetchSmsSuppressions,
} from "../api/api";

const BACKDROPS = [
    { value: "default", label: "Default", swatch: "linear-gradient(135deg,#0f5c54,#146d73)" },
    { value: "christmas", label: "Christmas", swatch: "linear-gradient(135deg,#7f1d1d,#b91c1c)" },
    { value: "christmas2", label: "Christmas 2", swatch: "linear-gradient(135deg,#14532d,#166534)" },
    { value: "valentine", label: "Valentine's", swatch: "linear-gradient(135deg,#4c0519,#be123c)" },
    { value: "memorialday", label: "Memorial Day", swatch: "linear-gradient(135deg,#14532d,#3f6212)" },
    { value: "july4th", label: "July 4th", swatch: "linear-gradient(135deg,#1e3a8a,#dc2626)" },
    { value: "halloween", label: "Halloween", swatch: "linear-gradient(135deg,#3d1230,#ff7a18)" },
    { value: "winter", label: "Winter", swatch: "linear-gradient(135deg,#0b1e3a,#7dd3fc)" },
    { value: "spring", label: "Spring", swatch: "linear-gradient(135deg,#14503f,#f9a8d4)" },
    { value: "summer", label: "Summer", swatch: "linear-gradient(135deg,#0e4f5c,#fbbf24)" },
    { value: "autumn", label: "Autumn", swatch: "linear-gradient(135deg,#4a2208,#ea580c)" },
    { value: "custom", label: "Custom photo", swatch: "linear-gradient(135deg,#334155,#94a3b8)" },
];

function formatPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) {
        return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
        return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    return phone || "—";
}

function SmsSuppressionCard() {
    const [suppressions, setSuppressions] = useState([]);
    const [phone, setPhone] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchSmsSuppressions();
            setSuppressions(Array.isArray(data) ? data : []);
        } catch (err) {
            setError(err.message || "Could not load SMS suppressions.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        let cancelled = false;
        fetchSmsSuppressions()
            .then((data) => {
                if (!cancelled) setSuppressions(Array.isArray(data) ? data : []);
            })
            .catch((err) => {
                if (!cancelled) setError(err.message || "Could not load SMS suppressions.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    async function addSuppression(event) {
        event.preventDefault();
        if (!phone.trim()) return;
        setError("");
        try {
            await createSmsSuppression(phone);
            setPhone("");
            await load();
        } catch (err) {
            setError(err.message || "Could not add suppression.");
        }
    }

    async function removeSuppression(id) {
        setError("");
        try {
            await deleteSmsSuppression(id);
            setSuppressions((prev) => prev.filter((item) => item._id !== id));
        } catch (err) {
            setError(err.message || "Could not remove suppression.");
        }
    }

    async function exportCsv() {
        setError("");
        try {
            const blob = await downloadSmsSuppressions();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `sms-suppressions-${new Date().toISOString().slice(0, 10)}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            setError(err.message || "Could not export suppressions.");
        }
    }

    return (
        <Card className="crm-card border-0 p-4 mt-4">
            <h5>SMS Suppression List</h5>
            <p className="text-muted small">
                Phone numbers that texted STOP or were manually suppressed. Campaigns,
                drip messages, birthday/win-back SMS, and auto-replies skip these numbers.
            </p>
            {error && <Alert variant="danger" className="py-2">{error}</Alert>}
            <Form onSubmit={addSuppression} className="d-flex gap-2 mb-3">
                <Form.Control
                    placeholder="Phone number to suppress"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                />
                <Button type="submit" variant="dark">Add</Button>
                <Button type="button" variant="outline-secondary" onClick={exportCsv}>
                    Export CSV
                </Button>
            </Form>
            <Form.Text className="text-muted d-block mb-3">
                Removing a suppression does not restore contact consent by itself — the contact must opt back in (for example by texting START) or have consent re-recorded on the contact record.
            </Form.Text>
            {loading ? (
                <p className="text-muted small">Loading…</p>
            ) : suppressions.length === 0 ? (
                <p className="text-muted small">No suppressed numbers.</p>
            ) : (
                <div className="d-flex flex-column gap-2">
                    {suppressions.map((item) => (
                        <div key={item._id} className="d-flex justify-content-between align-items-center border rounded px-3 py-2">
                            <div>
                                <div className="fw-semibold">{formatPhone(item.phone)}</div>
                                <small className="text-muted">
                                    {item.source || "twilio_keyword"}
                                    {item.keyword ? ` • ${item.keyword}` : ""}
                                    {item.optedOutAt ? ` • ${new Date(item.optedOutAt).toLocaleDateString()}` : ""}
                                </small>
                            </div>
                            <Button size="sm" variant="outline-danger" onClick={() => removeSuppression(item._id)}>
                                Remove
                            </Button>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}

function SettingsPage({ theme, onToggleTheme, backdrop, onBackdropChange }) {
    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader title="Settings" subtitle="Account and application settings." />
            <div className="crm-card border-0 p-4">
                <h5>Account</h5>
                <p className="text-muted small">Manage your profile, password, and preferences here.</p>
                <p className="small">For staff management (invite/deactivate), go to <a href="/staff">Staff Management</a>.</p>
                <h5 className="mt-3">Theme</h5>
                <p className="text-muted small">Use the theme toggle in the sidebar to switch between light and dark mode.</p>
                <h5 className="mt-3">Seasonal Backdrop</h5>
                <p className="text-muted small">
                    Change the app background for different seasons. Saved on this device.
                </p>
                <div className="d-flex flex-wrap gap-2 mt-2">
                    {BACKDROPS.map((b) => (
                        <button
                            key={b.value}
                            type="button"
                            onClick={() => onBackdropChange?.(b.value)}
                            className={`btn btn-sm ${backdrop === b.value ? "btn-primary" : "btn-outline-secondary"}`}
                            style={{
                                borderRadius: 10,
                                minWidth: 110,
                                backgroundImage: b.swatch,
                                color: backdrop === b.value ? "#fff" : "#fff",
                                textShadow: "0 1px 2px rgba(0,0,0,0.6)",
                                border: backdrop === b.value ? "2px solid #fff" : "1px solid rgba(255,255,255,0.3)",
                            }}
                        >
                            {b.label}
                        </button>
                    ))}
                </div>
                <Form.Text className="text-muted d-block mt-2">
                    Christmas uses your uploaded holiday photo; the others are built-in color themes.
                    "Custom photo" uses any image from the Media Library — click Wallpaper on a file there to set it.
                </Form.Text>
            </div>
            <SmsSuppressionCard />
            <Card className="crm-card border-0 p-4 mt-4">
                <h5>Developer Support</h5>
                <p className="text-muted small mb-2">
                    Something broken or behaving strangely? Use the chat bubble in the
                    bottom-right corner of any page to message the developer in-app,
                    or reach them directly:
                </p>
                <div className="d-flex flex-wrap gap-2">
                    <Button
                        variant="primary"
                        size="sm"
                        onClick={() => window.dispatchEvent(new Event("dps:open-support-chat"))}
                    >
                        Message developer
                    </Button>
                    <Button
                        variant="outline-primary"
                        size="sm"
                        href="mailto:samuelrjacquet@gmail.com?subject=DPS%20CRM%20support%20request"
                    >
                        Email developer
                    </Button>
                    <Button variant="outline-success" size="sm" href="sms:2138174982">
                        Text developer
                    </Button>
                </div>
                <Form.Text className="text-muted d-block mt-2">
                    samuelrjacquet@gmail.com &middot; (213) 817-4982
                </Form.Text>
            </Card>
        </AppLayout>
    );
}

export default SettingsPage;
