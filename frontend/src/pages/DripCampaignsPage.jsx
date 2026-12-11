import { useEffect, useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Spinner } from "react-bootstrap";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { fetchDripCampaigns, createDripCampaign, updateDripCampaign, deleteDripCampaign, enrollDripCampaign, generateCampaignCopy, fetchTemplates } from "../api/api";

function DripCampaignsPage({ theme, onToggleTheme, alert, contacts = [] }) {
    const [drips, setDrips] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [name, setName] = useState("");
    const [steps, setSteps] = useState([{ delayDays: 0, subject: "", body: "" }]);
    const [selectedContacts, setSelectedContacts] = useState([]);
    const [creating, setCreating] = useState(false);
    const [templates, setTemplates] = useState([]);
    const [aiGoal, setAiGoal] = useState("");
    const [aiLoading, setAiLoading] = useState(false);
    const [aiStepIdx, setAiStepIdx] = useState(0);
    const [aiMessage, setAiMessage] = useState("");
    const [editingDrip, setEditingDrip] = useState(null);
    const [expandedId, setExpandedId] = useState(null);

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchDripCampaigns();
            setDrips(Array.isArray(data) ? data : []);
        } catch (e) {
            setError(e.message || "Failed to load drip campaigns.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); fetchTemplates().then((d) => setTemplates(Array.isArray(d) ? d : [])).catch(() => {}); }, []);

    function addStep() {
        setSteps((prev) => [...prev, { delayDays: 3, subject: "", body: "" }]);
    }

    function updateStep(idx, field, value) {
        setSteps((prev) => prev.map((st, i) => (i === idx ? { ...st, [field]: value } : st)));
    }

    function removeStep(idx) {
        setSteps((prev) => prev.filter((_, i) => i !== idx));
    }

    async function handleAiGenerate() {
        if (!aiGoal.trim()) return;
        setAiLoading(true);
        setAiMessage("");
        try {
            const result = await generateCampaignCopy({
                audience: "drip campaign contacts",
                goal: aiGoal.trim(),
                tone: "professional and friendly",
            });
            setSteps((prev) => prev.map((st, i) =>
                i === aiStepIdx ? { ...st, subject: result.subject || st.subject, body: result.body || st.body } : st
            ));
            setAiMessage("Generated! Review and edit before saving.");
        } catch (e) {
            setAiMessage(e.message || "Generation failed.");
        } finally {
            setAiLoading(false);
        }
    }

    function resetForm() {
        setName("");
        setSteps([{ delayDays: 0, subject: "", body: "" }]);
        setSelectedContacts([]);
        setEditingDrip(null);
    }

    function startEdit(drip) {
        setEditingDrip(drip);
        setName(drip.name || "");
        setSteps(
            (drip.steps || []).map((s) => ({
                delayDays: s.delayDays ?? 0,
                subject: s.subject || "",
                body: s.body || "",
            }))
        );
        setSelectedContacts((drip.contactIds || []).map((id) => String(id)));
        setAiMessage("");
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    async function handleCreate(e) {
        e.preventDefault();
        if (!name.trim() || steps.length === 0) return;
        setCreating(true);
        setError("");
        try {
            if (editingDrip) {
                await updateDripCampaign(editingDrip._id, {
                    name: name.trim(),
                    steps,
                    contactIds: selectedContacts,
                    status: editingDrip.status === "paused" ? "paused" : "active",
                });
                // Enroll any newly added contacts; existing enrollments are skipped as duplicates.
                if (selectedContacts.length > 0) {
                    await enrollDripCampaign(editingDrip._id, selectedContacts);
                }
            } else {
                const drip = await createDripCampaign({ name: name.trim(), steps, contactIds: selectedContacts, status: "active" });
                // enroll
                if (selectedContacts.length > 0) {
                    await enrollDripCampaign(drip._id, selectedContacts);
                }
            }
            resetForm();
            await load();
        } catch (e) {
            setError(e.message || "Failed to save drip campaign.");
        } finally {
            setCreating(false);
        }
    }

    async function handleToggleStatus(drip) {
        const next = drip.status === "active" ? "paused" : "active";
        try {
            await updateDripCampaign(drip._id, { status: next });
            await load();
        } catch (e) {
            setError(e.message || "Failed to update status.");
        }
    }

    async function handleDelete(id) {
        if (!window.confirm("Delete this drip campaign?")) return;
        try {
            await deleteDripCampaign(id);
            setDrips((prev) => prev.filter((d) => d._id !== id));
        } catch (e) {
            setError(e.message || "Delete failed.");
        }
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader title="Drip Campaigns" subtitle="Send timed email sequences to selected contacts." />
            {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}
            {error && <Alert variant="danger">{error}</Alert>}

            <Row className="g-4">
                <Col md={5}>
                    <Card className="crm-card border-0">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>{editingDrip ? `Edit: ${editingDrip.name}` : "Create Drip Campaign"}</span>
                            {editingDrip && (
                                <Button size="sm" variant="outline-secondary" onClick={resetForm}>
                                    Cancel edit
                                </Button>
                            )}
                        </Card.Header>
                        <Card.Body>
                            <Form onSubmit={handleCreate}>
                                <Form.Control
                                    className="mb-2"
                                    placeholder="Campaign name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                />
                                <div className="mb-2 p-2 border rounded crm-soft-surface">
                                    <div className="small fw-semibold mb-1">✨ AI Generate Step</div>
                                    <div className="d-flex gap-2 mb-1">
                                        <Form.Control
                                            size="sm"
                                            placeholder="Step index (1-based)"
                                            type="number"
                                            min={1}
                                            max={steps.length}
                                            value={aiStepIdx + 1}
                                            onChange={(e) => setAiStepIdx(Math.max(0, Number(e.target.value) - 1))}
                                        />
                                    </div>
                                    <Form.Control
                                        size="sm"
                                        className="mb-1"
                                        placeholder="What should this step say? (e.g. welcome new clients)"
                                        value={aiGoal}
                                        onChange={(e) => setAiGoal(e.target.value)}
                                    />
                                    <Button size="sm" variant="primary" disabled={aiLoading || !aiGoal.trim()} onClick={handleAiGenerate}>
                                        {aiLoading ? "Generating..." : "Generate"}
                                    </Button>
                                    {aiMessage && <div className="small text-muted mt-1">{aiMessage}</div>}
                                </div>

                                {steps.map((step, idx) => (
                                    <div key={idx} className="border rounded p-2 mb-2">
                                        <div className="d-flex justify-content-between mb-1">
                                            <strong className="small">Step {idx + 1}</strong>
                                            {steps.length > 1 && (
                                                <Button size="sm" variant="outline-danger" onClick={() => removeStep(idx)}>
                                                    ×
                                                </Button>
                                            )}
                                        </div>
                                        <Form.Control
                                            className="mb-1"
                                            type="number"
                                            min={0}
                                            placeholder="Delay (days)"
                                            value={step.delayDays}
                                            onChange={(e) => updateStep(idx, "delayDays", Number(e.target.value))}
                                        />
                                        <Form.Select
                                            className="mb-1"
                                            value=""
                                            onChange={(e) => {
                                                const tpl = templates.find((t) => t._id === e.target.value);
                                                if (tpl) updateStep(idx, "body", tpl.body);
                                            }}
                                        >
                                            <option value="">Use a template (optional)</option>
                                            {templates.map((t) => (
                                                <option key={t._id} value={t._id}>{t.name}</option>
                                            ))}
                                        </Form.Select>
                                        <Form.Control
                                            className="mb-1"
                                            placeholder="Subject"
                                            value={step.subject}
                                            onChange={(e) => updateStep(idx, "subject", e.target.value)}
                                        />
                                        <Form.Control
                                            as="textarea"
                                            rows={2}
                                            placeholder="Body (use {{firstName}})"
                                            value={step.body}
                                            onChange={(e) => updateStep(idx, "body", e.target.value)}
                                        />
                                    </div>
                                ))}
                                <Button type="button" size="sm" variant="outline-secondary" className="mb-2" onClick={addStep}>
                                    + Add Step
                                </Button>

                                <Form.Label className="small fw-semibold mt-2">Enroll Contacts</Form.Label>
                                <div style={{ maxHeight: 180, overflowY: "auto" }} className="border rounded p-2 mb-2">
                                    {contacts.map((c) => (
                                        <Form.Check
                                            key={c._id}
                                            type="checkbox"
                                            label={`${c.firstName} ${c.lastName}`}
                                            checked={selectedContacts.includes(c._id)}
                                            onChange={(e) => {
                                                if (e.target.checked) setSelectedContacts((prev) => [...prev, c._id]);
                                                else setSelectedContacts((prev) => prev.filter((id) => id !== c._id));
                                            }}
                                        />
                                    ))}
                                </div>

                                <Button
                                    type="button"
                                    variant="outline-secondary"
                                    className="w-100 mb-2"
                                    onClick={() => {
                                        setName("Welcome Series");
                                        setSteps([
                                            { delayDays: 0, subject: "Welcome to DPS Professional Tax Services!", body: "Hi {{firstName}}, welcome! We're glad to have you. Reply to this email or call (973) 327-2340 to schedule your appointment. – DPS Team" },
                                            { delayDays: 3, subject: "Don't forget your tax documents", body: "Hi {{firstName}}, just a reminder to gather your W-2s, 1099s, and other tax documents. Upload them securely via our portal. Questions? Call (973) 327-2340." },
                                            { delayDays: 7, subject: "Ready to file? Book your appointment", body: "Hi {{firstName}}, your documents are ready to review. Book your appointment at https://www.dpstaxpro.com/booking or call (973) 327-2340. – DPS Professional Tax Services" },
                                        ]);
                                    }}
                                >
                                    Load Sample Drip
                                </Button>

                                <Button type="submit" variant="success" className="w-100" disabled={creating}>
                                    {creating ? "Saving..." : editingDrip ? "Save Changes" : "Create & Enroll"}
                                </Button>
                            </Form>
                        </Card.Body>
                    </Card>
                </Col>

                <Col md={7}>
                    <Card className="crm-card border-0">
                        <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                            <span>Drip Campaigns</span>
                            <span className="badge bg-secondary">{drips.length}</span>
                        </Card.Header>
                        <Card.Body>
                            {loading ? (
                                <Spinner animation="border" />
                            ) : drips.length === 0 ? (
                                <p className="text-muted">No drip campaigns yet.</p>
                            ) : (
                                drips.map((d) => {
                                    const enrolledNames = (d.contactIds || [])
                                        .map((id) => contacts.find((c) => String(c._id) === String(id)))
                                        .filter(Boolean)
                                        .map((c) => `${c.firstName || ""} ${c.lastName || ""}`.trim())
                                        .filter(Boolean);
                                    const expanded = expandedId === d._id;
                                    return (
                                        <div key={d._id} className="border rounded p-3 mb-2">
                                            <div className="d-flex justify-content-between align-items-start">
                                                <div>
                                                    <strong>{d.name}</strong>
                                                    <div className="small text-muted">
                                                        {d.steps.length} step(s) · {d.contactIds?.length || 0} contacts · {d.status}
                                                        {enrolledNames.length > 0 && ` · ${enrolledNames.slice(0, 3).join(", ")}${enrolledNames.length > 3 ? "…" : ""}`}
                                                    </div>
                                                </div>
                                                <div className="d-flex gap-1 flex-wrap">
                                                    <Button
                                                        size="sm"
                                                        variant={expanded ? "secondary" : "outline-secondary"}
                                                        onClick={() => setExpandedId(expanded ? null : d._id)}
                                                    >
                                                        {expanded ? "Hide" : "View"}
                                                    </Button>
                                                    <Button size="sm" variant="outline-primary" onClick={() => startEdit(d)}>
                                                        Edit
                                                    </Button>
                                                    {(d.status === "active" || d.status === "paused") && (
                                                        <Button size="sm" variant="outline-warning" onClick={() => handleToggleStatus(d)}>
                                                            {d.status === "active" ? "Pause" : "Resume"}
                                                        </Button>
                                                    )}
                                                    <Button size="sm" variant="outline-danger" onClick={() => handleDelete(d._id)}>
                                                        Delete
                                                    </Button>
                                                </div>
                                            </div>
                                            {expanded && (
                                                <div className="mt-2 pt-2 border-top">
                                                    {(d.steps || []).map((step, idx) => (
                                                        <div key={idx} className="mb-2 small">
                                                            <strong>
                                                                Step {idx + 1}
                                                                {step.delayDays ? ` (sends ${step.delayDays} day${step.delayDays === 1 ? "" : "s"} after previous)` : " (sends immediately)"}
                                                            </strong>
                                                            {step.subject && <div>Subject: {step.subject}</div>}
                                                            <div style={{ whiteSpace: "pre-wrap" }}>{step.body}</div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </Card.Body>
                    </Card>
                </Col>
            </Row>
        </AppLayout>
    );
}

export default DripCampaignsPage;
