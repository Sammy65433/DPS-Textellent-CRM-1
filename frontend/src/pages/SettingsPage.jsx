import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { Form } from "react-bootstrap";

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
        </AppLayout>
    );
}

export default SettingsPage;
