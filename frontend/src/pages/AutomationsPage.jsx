import { useEffect, useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Spinner } from "react-bootstrap";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { fetchAutoResponders, updateAutoResponder } from "../api/api";

function AutomationsPage({ theme, onToggleTheme, alert }) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState("");

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchAutoResponders();
            setItems(Array.isArray(data) ? data : []);
        } catch (e) {
            setError(e.message || "Failed to load automations.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); }, []);

    function getItem(type) {
        return items.find((i) => i.type === type);
    }

    async function save(type, payload) {
        setSaving(type);
        setError("");
        try {
            const updated = await updateAutoResponder(type, payload);
            setItems((prev) => prev.map((i) => (i.type === type ? updated : i)));
        } catch (e) {
            setError(e.message || "Save failed.");
        } finally {
            setSaving("");
        }
    }

    const ooo = getItem("out_of_office");
    const ah = getItem("after_hours");
    const bd = getItem("birthday");
    const wb = getItem("win_back");
    const rc = getItem("receptionist");

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader title="Automations" subtitle="Configure responder settings and birthday greetings." />
            {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}
            {error && <Alert variant="danger">{error}</Alert>}

            {loading ? (
                <Spinner animation="border" />
            ) : (
                <>
                    <Row className="g-4">
                        {/* Out of Office */}
                        <Col md={6}>
                            <Card className="crm-card border-0" data-tour="automations-out-of-office">
                                <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                    <span>Out-of-Office Responder</span>
                                    <Form.Check
                                        type="switch"
                                        label={ooo?.active ? "Active" : "Inactive"}
                                        checked={!!ooo?.active}
                                        onChange={(e) => save("out_of_office", { active: e.target.checked })}
                                    />
                                </Card.Header>
                                <Card.Body>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Start Date</Form.Label>
                                        <Form.Control type="date" value={ooo?.startDate ? new Date(ooo.startDate).toISOString().slice(0, 10) : ""} onChange={(e) => save("out_of_office", { startDate: e.target.value || null })} />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">End Date</Form.Label>
                                        <Form.Control type="date" value={ooo?.endDate ? new Date(ooo.endDate).toISOString().slice(0, 10) : ""} onChange={(e) => save("out_of_office", { endDate: e.target.value || null })} />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Channels</Form.Label>
                                        <Form.Select value={ooo?.channels || "both"} onChange={(e) => save("out_of_office", { channels: e.target.value })}>
                                            <option value="sms">SMS only</option>
                                            <option value="email">Email only</option>
                                            <option value="both">SMS + Email</option>
                                        </Form.Select>
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">SMS Message</Form.Label>
                                        <Form.Control as="textarea" rows={2} value={ooo?.smsMessage || ""} onChange={(e) => save("out_of_office", { smsMessage: e.target.value })} placeholder="We are out of the office. We'll get back to you soon." />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Email Message</Form.Label>
                                        <Form.Control as="textarea" rows={2} value={ooo?.emailMessage || ""} onChange={(e) => save("out_of_office", { emailMessage: e.target.value })} placeholder="We are out of the office. We'll get back to you soon." />
                                    </Form.Group>
                                    {saving === "out_of_office" && <span className="small text-muted">Saving...</span>}
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* After Hours */}
                        <Col md={6}>
                            <Card className="crm-card border-0" data-tour="automations-after-hours">
                                <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                    <span>After-Hours Responder</span>
                                    <Form.Check
                                        type="switch"
                                        label={ah?.active ? "Active" : "Inactive"}
                                        checked={!!ah?.active}
                                        onChange={(e) => save("after_hours", { active: e.target.checked })}
                                    />
                                </Card.Header>
                                <Card.Body>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Start Time (after this hour)</Form.Label>
                                        <Form.Control type="time" value={ah?.startTime || "17:00"} onChange={(e) => save("after_hours", { startTime: e.target.value })} />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">End Time (before this hour)</Form.Label>
                                        <Form.Control type="time" value={ah?.endTime || "09:00"} onChange={(e) => save("after_hours", { endTime: e.target.value })} />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Channels</Form.Label>
                                        <Form.Select value={ah?.channels || "both"} onChange={(e) => save("after_hours", { channels: e.target.value })}>
                                            <option value="sms">SMS only</option>
                                            <option value="email">Email only</option>
                                            <option value="both">SMS + Email</option>
                                        </Form.Select>
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">SMS Message</Form.Label>
                                        <Form.Control as="textarea" rows={2} value={ah?.smsMessage || ""} onChange={(e) => save("after_hours", { smsMessage: e.target.value })} placeholder="We are currently closed. We'll respond during business hours." />
                                    </Form.Group>
                                    <Form.Group className="mb-2">
                                        <Form.Label className="small fw-semibold">Email Message</Form.Label>
                                        <Form.Control as="textarea" rows={2} value={ah?.emailMessage || ""} onChange={(e) => save("after_hours", { emailMessage: e.target.value })} placeholder="We are currently closed. We'll respond during business hours." />
                                    </Form.Group>
                                    {saving === "after_hours" && <span className="small text-muted">Saving...</span>}
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* AI Receptionist */}
                        <Col md={12}>
                            <Card className="crm-card border-0" data-tour="automations-receptionist">
                                <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                    <span>AI Receptionist (Alex)</span>
                                    <Form.Check
                                        type="switch"
                                        label={rc?.active ? "On" : "Off"}
                                        checked={!!rc?.active}
                                        disabled={saving === "receptionist"}
                                        onChange={(e) => save("receptionist", { active: e.target.checked })}
                                    />
                                </Card.Header>
                                <Card.Body>
                                    <p className="small text-muted mb-2">
                                        Controls the Vapi phone line <strong>+1 (908) 487-9934</strong>. On = Alex answers and can book appointments. Off = the number switches to the after-hours assistant.
                                    </p>
                                    {saving === "receptionist" && <span className="small text-muted">Updating phone line…</span>}
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* Birthday Greeting */}
                        <Col md={12}>
                            <Card className="crm-card border-0" data-tour="automations-birthday">
                                <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                    <span>Birthday Greeting</span>
                                    <Form.Check
                                        type="switch"
                                        label={bd?.active ? "Active" : "Inactive"}
                                        checked={!!bd?.active}
                                        onChange={(e) => save("birthday", { active: e.target.checked })}
                                    />
                                </Card.Header>
                                <Card.Body>
                                    <Row className="g-3">
                                        <Col md={4}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Send Time</Form.Label>
                                                <Form.Control type="time" value={bd?.sendTime || "09:00"} onChange={(e) => save("birthday", { sendTime: e.target.value })} />
                                            </Form.Group>
                                        </Col>
                                        <Col md={8}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Channels</Form.Label>
                                                <Form.Select value={bd?.channels || "both"} onChange={(e) => save("birthday", { channels: e.target.value })}>
                                                    <option value="sms">SMS only</option>
                                                    <option value="email">Email only</option>
                                                    <option value="both">SMS + Email</option>
                                                </Form.Select>
                                            </Form.Group>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">SMS Message</Form.Label>
                                                <Form.Control as="textarea" rows={2} value={bd?.smsMessage || ""} onChange={(e) => save("birthday", { smsMessage: e.target.value })} placeholder="Happy Birthday {{firstName}}! 🎉" />
                                            </Form.Group>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Email Message</Form.Label>
                                                <Form.Control as="textarea" rows={2} value={bd?.emailMessage || ""} onChange={(e) => save("birthday", { emailMessage: e.target.value })} placeholder="Happy Birthday {{firstName}}! 🎉" />
                                            </Form.Group>
                                        </Col>
                                    </Row>
                                    {saving === "birthday" && <span className="small text-muted">Saving...</span>}
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* Win-Back (Inactive Clients) */}
                        <Col md={12}>
                            <Card className="crm-card border-0" data-tour="automations-winback">
                                <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                    <span>Win-Back — Inactive Clients</span>
                                    <Form.Check
                                        type="switch"
                                        label={wb?.active ? "Active" : "Inactive"}
                                        checked={!!wb?.active}
                                        onChange={(e) => save("win_back", { active: e.target.checked })}
                                    />
                                </Card.Header>
                                <Card.Body>
                                    <Row className="g-3">
                                        <Col md={4}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Inactive After (days)</Form.Label>
                                                <Form.Control
                                                    type="number"
                                                    min={1}
                                                    max={3650}
                                                    value={wb?.inactiveDays ?? 365}
                                                    onChange={(e) => save("win_back", { inactiveDays: Number(e.target.value) })}
                                                />
                                                <Form.Text className="text-muted">
                                                    Clients with no appointment in this many days get a check-in message. Default 365.
                                                </Form.Text>
                                            </Form.Group>
                                        </Col>
                                        <Col md={4}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Send Time</Form.Label>
                                                <Form.Control type="time" value={wb?.sendTime || "09:00"} onChange={(e) => save("win_back", { sendTime: e.target.value })} />
                                            </Form.Group>
                                        </Col>
                                        <Col md={4}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Channels</Form.Label>
                                                <Form.Select value={wb?.channels || "both"} onChange={(e) => save("win_back", { channels: e.target.value })}>
                                                    <option value="sms">SMS only</option>
                                                    <option value="email">Email only</option>
                                                    <option value="both">SMS + Email</option>
                                                </Form.Select>
                                            </Form.Group>
                                        </Col>
                                        <Col md={6}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">SMS Message</Form.Label>
                                                <Form.Control as="textarea" rows={3} value={wb?.smsMessage || ""} onChange={(e) => save("win_back", { smsMessage: e.target.value })} placeholder="Hi {{firstName}}, we miss you at DPS…" />
                                            </Form.Group>
                                        </Col>
                                        <Col md={6}>
                                            <Form.Group className="mb-2">
                                                <Form.Label className="small fw-semibold">Email Message</Form.Label>
                                                <Form.Control as="textarea" rows={3} value={wb?.emailMessage || ""} onChange={(e) => save("win_back", { emailMessage: e.target.value })} placeholder="Hi {{firstName}}, it's been a while since your last visit…" />
                                            </Form.Group>
                                        </Col>
                                        <Col md={12}>
                                            <Form.Check
                                                type="checkbox"
                                                id="wb-ai-personalize"
                                                label="AI-personalize each message (Groq writes a unique message per client using their visit history — capped at 30 clients/day)"
                                                checked={!!wb?.aiPersonalize}
                                                onChange={(e) => save("win_back", { aiPersonalize: e.target.checked })}
                                            />
                                        </Col>
                                    </Row>
                                    {saving === "win_back" && <span className="small text-muted">Saving...</span>}
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>

                    <p className="small text-muted mt-3" data-tour="automations-delivery-note">
                        <strong>Current delivery status:</strong> Out-of-office and after-hours SMS auto-replies send automatically when someone texts the Twilio number during the configured window; replies appear in the contact's conversation. Birthday greetings run on the daily scheduler — with the toggle off they send the default email, and when active they follow the selected channels, messages, and send time. Win-Back emails/texts clients who haven't booked an appointment within the configured number of days, once per day at the send time. SMS requires a configured Twilio account and does not send while in mock mode.
                    </p>
                </>
            )}
        </AppLayout>
    );
}

export default AutomationsPage;
