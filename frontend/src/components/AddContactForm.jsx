import { useEffect, useState } from "react";
import { Card, Form, Button } from "react-bootstrap";
import { FaChevronDown, FaChevronUp, FaTimes } from "react-icons/fa";

export const CLIENT_NEED_OPTIONS = [
    "Client needs follow-up on missing documents",
    "First-time filer",
    "Referred by existing client",
    "Prefers phone contact",
    "Has complex return - schedule extra time",
    "Signed up but never booked",
    "Filed last year - remind to file this year",
];

function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function AddContactForm({
    contactForm,
    setContactForm,
    onCreateContact,
    isEditing,
    onCancelEdit,
    collapsible = false,
    defaultOpen = true,
}) {
    const [cfKey, setCfKey] = useState("");
    const [cfValue, setCfValue] = useState("");
    const [open, setOpen] = useState(defaultOpen || isEditing);

    useEffect(() => {
        if (isEditing) setOpen(true);
    }, [isEditing]);

    function addCustomField() {
        const key = cfKey.trim();
        const value = cfValue.trim();
        if (!key) return;
        setContactForm((prev) => ({
            ...prev,
            customFields: { ...(prev.customFields || {}), [key]: value },
        }));
        setCfKey("");
        setCfValue("");
    }

    function removeCustomField(key) {
        setContactForm((prev) => {
            const next = { ...(prev.customFields || {}) };
            delete next[key];
            return { ...prev, customFields: next };
        });
    }

    const clientNeeds = Array.isArray(contactForm.clientNeeds) ? contactForm.clientNeeds : [];
    const needLabels = new Set(clientNeeds.map((n) => n.label));

    function addClientNeed(label) {
        if (needLabels.has(label)) return;
        setContactForm((prev) => ({
            ...prev,
            clientNeeds: [...(Array.isArray(prev.clientNeeds) ? prev.clientNeeds : []), { label, done: false, doneDate: "" }],
        }));
    }

    function updateClientNeed(index, patch) {
        setContactForm((prev) => ({
            ...prev,
            clientNeeds: (prev.clientNeeds || []).map((item, i) => (i === index ? { ...item, ...patch } : item)),
        }));
    }

    function removeClientNeed(index) {
        setContactForm((prev) => ({
            ...prev,
            clientNeeds: (prev.clientNeeds || []).filter((_, i) => i !== index),
        }));
    }

    return (
        <Card className="crm-card page-panel-contacts border-0 shadow-sm mb-4">
            <Card.Header
                className="card-header-clean"
                onClick={collapsible ? () => setOpen((o) => !o) : undefined}
                style={collapsible ? { cursor: "pointer", userSelect: "none" } : undefined}
            >
                <span className="d-flex justify-content-between align-items-center w-100">
                    <span>{isEditing ? "Edit Contact" : "Add Contact"}</span>
                    {collapsible &&
                        (open ? <FaChevronUp size={12} /> : <FaChevronDown size={12} />)}
                </span>
            </Card.Header>

            {(!collapsible || open) && (
            <Card.Body>
                <Form onSubmit={onCreateContact}>
                    <Form.Control
                        className="mb-2"
                        placeholder="First name"
                        value={contactForm.firstName}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, firstName: e.target.value }))
                        }
                    />

                    <Form.Control
                        className="mb-2"
                        placeholder="Last name"
                        value={contactForm.lastName}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, lastName: e.target.value }))
                        }
                    />

                    <Form.Control
                        className="mb-2"
                        placeholder="Phone"
                        value={contactForm.phone}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, phone: e.target.value }))
                        }
                    />

                    <Form.Control
                        className="mb-2"
                        placeholder="Email"
                        value={contactForm.email}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, email: e.target.value }))
                        }
                    />

                    <Form.Control
                        className="mb-2"
                        type="date"
                        placeholder="Birthday"
                        value={contactForm.birthday || ""}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, birthday: e.target.value }))
                        }
                    />

                    <div className="mb-2 p-2 border rounded">
                        <div className="fw-semibold small mb-1">Marketing consent</div>
                        <Form.Check
                            type="checkbox"
                            id="smsMarketingConsent"
                            label="Agreed to SMS marketing messages"
                            checked={!!contactForm.smsMarketingConsent}
                            onChange={e =>
                                setContactForm(prev => ({
                                    ...prev,
                                    smsMarketingConsent: e.target.checked,
                                    smsOptedOut: e.target.checked ? false : prev.smsOptedOut,
                                }))
                            }
                        />
                        <Form.Check
                            type="checkbox"
                            id="smsOptedOut"
                            label="Opted out of SMS"
                            checked={!!contactForm.smsOptedOut}
                            onChange={e =>
                                setContactForm(prev => ({
                                    ...prev,
                                    smsOptedOut: e.target.checked,
                                    smsMarketingConsent: e.target.checked ? false : prev.smsMarketingConsent,
                                }))
                            }
                        />
                        <Form.Check
                            type="checkbox"
                            id="emailMarketingConsent"
                            label="Agreed to email marketing messages"
                            checked={!!contactForm.emailMarketingConsent}
                            onChange={e =>
                                setContactForm(prev => ({
                                    ...prev,
                                    emailMarketingConsent: e.target.checked,
                                    emailOptedOut: e.target.checked ? false : prev.emailOptedOut,
                                }))
                            }
                        />
                        <Form.Check
                            type="checkbox"
                            id="emailOptedOut"
                            label="Opted out of email"
                            checked={!!contactForm.emailOptedOut}
                            onChange={e =>
                                setContactForm(prev => ({
                                    ...prev,
                                    emailOptedOut: e.target.checked,
                                    emailMarketingConsent: e.target.checked ? false : prev.emailMarketingConsent,
                                }))
                            }
                        />
                    </div>

                    <Form.Control
                        className="mb-2"
                        placeholder="Tags (comma separated)"
                        value={contactForm.tags}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, tags: e.target.value }))
                        }
                    />

                    <Form.Control
                        as="textarea"
                        rows={4}
                        className="mb-2"
                        placeholder="Notes"
                        value={contactForm.notes}
                        onChange={e =>
                            setContactForm(prev => ({ ...prev, notes: e.target.value }))
                        }
                    />
                    <div className="mb-3">
                        <div className="fw-semibold small mb-1">Client needs</div>
                        <div className="booking-note-suggestions mb-2">
                            {CLIENT_NEED_OPTIONS.filter((tip) => !needLabels.has(tip)).map((tip) => (
                                <button
                                    key={tip}
                                    type="button"
                                    className="booking-note-chip"
                                    onClick={() => addClientNeed(tip)}
                                >
                                    + {tip}
                                </button>
                            ))}
                            {CLIENT_NEED_OPTIONS.every((tip) => needLabels.has(tip)) && (
                                <span className="small text-muted">All common needs added.</span>
                            )}
                        </div>
                        {clientNeeds.length > 0 && (
                            <div className="client-needs-list">
                                {clientNeeds.map((need, index) => (
                                    <div key={`${need.label}-${index}`} className={`client-need-row${need.done ? " done" : ""}`}>
                                        <Form.Check
                                            type="checkbox"
                                            id={`client-need-${index}`}
                                            checked={!!need.done}
                                            onChange={(e) =>
                                                updateClientNeed(index, {
                                                    done: e.target.checked,
                                                    doneDate: e.target.checked ? (need.doneDate || todayKey()) : "",
                                                })
                                            }
                                        />
                                        <span className="client-need-label">{need.label}</span>
                                        {need.done && (
                                            <input
                                                type="date"
                                                className="client-need-date"
                                                value={need.doneDate || ""}
                                                onChange={(e) => updateClientNeed(index, { doneDate: e.target.value })}
                                                title="Date completed"
                                            />
                                        )}
                                        <Button
                                            size="sm"
                                            variant="link"
                                            className="text-danger p-0 ms-auto"
                                            onClick={() => removeClientNeed(index)}
                                            aria-label={`Remove ${need.label}`}
                                        >
                                            <FaTimes />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="mb-3">
                        <div className="fw-semibold small mb-1">Custom Fields</div>
                        {Object.entries(contactForm.customFields || {}).map(([k, v]) => (
                            <div key={k} className="d-flex gap-2 mb-1 align-items-center">
                                <Form.Control size="sm" value={k} readOnly />
                                <Form.Control size="sm" value={v} readOnly />
                                <Button size="sm" variant="outline-danger" onClick={() => removeCustomField(k)}>
                                    ×
                                </Button>
                            </div>
                        ))}
                        <div className="d-flex gap-2">
                            <Form.Control
                                size="sm"
                                placeholder="Field name"
                                value={cfKey}
                                onChange={(e) => setCfKey(e.target.value)}
                            />
                            <Form.Control
                                size="sm"
                                placeholder="Value"
                                value={cfValue}
                                onChange={(e) => setCfValue(e.target.value)}
                            />
                            <Button size="sm" variant="outline-primary" onClick={addCustomField}>
                                Add
                            </Button>
                        </div>
                    </div>

                    <div className="d-flex gap-2">
                        <Button type="submit" variant="dark" className="w-100">
                            {isEditing ? "Update Contact" : "Add Contact"}
                        </Button>

                        {isEditing && (
                            <Button
                                type="button"
                                variant="outline-secondary"
                                onClick={onCancelEdit}
                            >
                                Cancel
                            </Button>
                        )}
                    </div>
                </Form>
            </Card.Body>
            )}
        </Card>
    );
}

export default AddContactForm;
