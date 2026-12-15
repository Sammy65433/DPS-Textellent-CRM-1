import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Col, ListGroup, Row, Spinner } from "react-bootstrap";
import { FaTrash, FaChevronDown, FaChevronUp } from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import ContactsList from "../components/ContactsList";
import ContactsTable from "../components/ContactsTable";
import AddContactForm from "../components/AddContactForm";
import EmailComposer from "../components/EmailComposer";
import ContactDocuments from "../components/ContactDocuments";
import EmailContactSummaryCard from "../components/EmailContactSummaryCard";

function EmailsPage({
    theme,
    onToggleTheme,
    alert,
    contacts,
    emails = [],
    selectedContact,
    emailMessages,
    conversation = [],
    loadingEmails,
    emailForm,
    setEmailForm,
    contactForm,
    setContactForm,
    templates,
    editingContact,
    onSelectContact,
    onSendEmail,
    onCreateContact,
    onEditContact,
    onDeleteContact,
    onCancelEditContact,
    onDeleteEmail,
    onDeleteEmailConversation,
}) {
    const [searchTerm, setSearchTerm] = useState("");
    const [showRecentEmails, setShowRecentEmails] = useState(false);
    const [showComposer, setShowComposer] = useState(false);
    const [openPanel, setOpenPanel] = useState("history");
    const [sendingInvite, setSendingInvite] = useState(false);
    const [inviteFeedback, setInviteFeedback] = useState(null);
    const navigate = useNavigate();
    const location = useLocation();

    const recentEmails = useMemo(
        () =>
            [...emails]
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .slice(0, 10),
        [emails]
    );

    function openEmailContact(email) {
        const contact = email.contactId;
        if (contact && contact._id && onSelectContact) {
            onSelectContact(contact);
        }
    }

    useEffect(() => {
        const templateId = location.state?.templateId;
        if (templateId) {
            setEmailForm((prev) => ({ ...prev, templateId }));
        }
    }, [location.state?.templateId]);

    const filteredContacts = useMemo(() => {
        const search = searchTerm.toLowerCase();

        return contacts.filter((contact) => {
            const fullName =
                `${contact.firstName || ""} ${contact.lastName || ""}`.toLowerCase();
            const phone = (contact.phone || "").toLowerCase();
            const email = (contact.email || "").toLowerCase();
            const tags = (contact.tags || "").toLowerCase();
            const notes = (contact.notes || "").toLowerCase();

            return (
                fullName.includes(search) ||
                phone.includes(search) ||
                email.includes(search) ||
                tags.includes(search) ||
                notes.includes(search)
            );
        });
    }, [contacts, searchTerm]);

    function handleSelectContact(contact) {
        setInviteFeedback(null);
        onSelectContact(contact);
    }

    async function handleSendAccountLinkInvitation() {
        if (!selectedContact?._id || sendingInvite) return;

        const contact = selectedContact;
        const name =
            `${contact.firstName || ""} ${contact.lastName || ""}`.trim() ||
            "this contact";
        const email = contact.email?.trim();

        if (!email) {
            setInviteFeedback({
                variant: "warning",
                message: "This contact needs an email address.",
            });
            return;
        }

        if (
            !window.confirm(`Send an account-link invitation to ${name} at ${email}?`)
        ) {
            return;
        }

        setSendingInvite(true);
        setInviteFeedback(null);

        try {
            const token = localStorage.getItem("token");
            if (!token) throw new Error("Staff login required.");

            const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:5002")
                .replace(/\/$/, "");

            const response = await fetch(
                `${apiBase}/api/contact-links/${encodeURIComponent(contact._id)}/request`,
                {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                }
            );

            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(
                    data.message || "Could not send the account-link invitation."
                );
            }

            setInviteFeedback({
                variant: "success",
                message: `Account-link invitation sent to ${email}.`,
            });
        } catch (error) {
            setInviteFeedback({
                variant: "danger",
                message: error.message || "Could not send the invitation.",
            });
        } finally {
            setSendingInvite(false);
        }
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <div className="email-page-theme">
                <PageHeader
                    title="Emails"
                    subtitle="Manage email communication with your contacts."
                />

                {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}

                {inviteFeedback && (
                    <Alert
                        variant={inviteFeedback.variant}
                        dismissible
                        onClose={() => setInviteFeedback(null)}
                    >
                        {inviteFeedback.message}
                    </Alert>
                )}

                <Card className="crm-card border-0 mb-3" data-tour="emails-recent">
                    <Card.Header
                        className="card-header-clean d-flex justify-content-between align-items-center"
                        style={{ cursor: "pointer", userSelect: "none" }}
                        onClick={() => setShowRecentEmails((v) => !v)}
                    >
                        <span className="d-flex align-items-center gap-2">
                            Recent Emails
                            <Badge bg="secondary">{recentEmails.length}</Badge>
                        </span>
                        {showRecentEmails ? <FaChevronUp /> : <FaChevronDown />}
                    </Card.Header>
                    {showRecentEmails && (
                    <div>
                    <ListGroup variant="flush" style={{ maxHeight: "280px", overflowY: "auto" }}>
                        {recentEmails.length === 0 ? (
                            <ListGroup.Item>No emails yet.</ListGroup.Item>
                        ) : (
                            recentEmails.map((email) => {
                                const contact = email.contactId;
                                const clickable = !!(contact && contact._id);
                                return (
                                    <ListGroup.Item
                                        key={email._id}
                                        onClick={() => openEmailContact(email)}
                                        style={clickable ? { cursor: "pointer" } : undefined}
                                    >
                                        <div className="d-flex justify-content-between align-items-start gap-2">
                                            <div className="flex-grow-1">
                                                <div className="fw-semibold">{email.toEmail}</div>
                                                <div>{email.subject}</div>
                                                <small className="text-muted">
                                                    email • {new Date(email.createdAt).toLocaleString()}
                                                </small>
                                            </div>
                                            <Button
                                                size="sm"
                                                variant="outline-danger"
                                                className="py-0 px-2"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onDeleteEmail?.(email._id);
                                                }}
                                                title="Delete"
                                            >
                                                ×
                                            </Button>
                                        </div>
                                    </ListGroup.Item>
                                );
                            })
                        )}
                    </ListGroup>
                    </div>
                    )}
                </Card>

                <Row className="g-4">
                    <Col md={12} className="contacts-column-compact">
                        <ContactsTable
                            contacts={filteredContacts}
                            selectedContact={selectedContact}
                            onSelectContact={handleSelectContact}
                            onEditContact={onEditContact}
                            onDeleteContact={onDeleteContact}
                            searchTerm={searchTerm}
                            setSearchTerm={setSearchTerm}
                        />
                    </Col>

                </Row>
                <Row className="g-4">
                    <Col md={8} className="panel-column">
                        <div className="panel-tabs d-flex gap-2 mb-3 flex-wrap">
                            {[
                                ["history", "Email History"],
                                ["details", "Contact Details"],
                                ["documents", "Documents"],
                            ].map(([key, label]) => (
                                <Button
                                    key={key}
                                    size="sm"
                                    variant={openPanel === key ? "primary" : "outline-primary"}
                                    onClick={() => setOpenPanel(key)}
                                >
                                    {label}
                                </Button>
                            ))}
                        </div>

                        {openPanel === "history" && (
                        <Card className="email-history-card page-panel-emails border-0" data-tour="emails-list">
                            <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                                <span>Email History</span>
                                {selectedContact && emailMessages.length > 0 && (
                                    <Button
                                        size="sm"
                                        variant="outline-danger"
                                        onClick={() =>
                                            onDeleteEmailConversation(selectedContact._id)
                                        }
                                    >
                                        Delete All
                                    </Button>
                                )}
                            </Card.Header>

                            <Card.Body className="email-thread-body">
                                {!selectedContact ? (
                                    <p className="conversation-empty">
                                        Select a contact to view email history.
                                    </p>
                                ) : loadingEmails ? (
                                    <Spinner animation="border" />
                                ) : emailMessages.length === 0 ? (
                                    <p className="conversation-empty">
                                        No emails sent to this contact yet.
                                    </p>
                                ) : (
                                    <div className="email-stack">
                                        {emailMessages.map((email) => (
                                            <div key={email._id} className="email-row">
                                                <div className="email-bubble">
                                                    <div className="d-flex justify-content-between align-items-start gap-3">
                                                        <div className="w-100">
                                                            <div className="email-subject">
                                                                {email.subject}
                                                            </div>
                                                            <div className="email-body-text">
                                                                {email.body}
                                                            </div>
                                                            <div className="email-meta">
                                                                email •{" "}
                                                                {new Date(email.createdAt).toLocaleString()}
                                                            </div>
                                                        </div>

                                                        <Button
                                                            size="sm"
                                                            variant="link"
                                                            className="message-delete-btn"
                                                            onClick={() => onDeleteEmail(email._id)}
                                                        >
                                                            <FaTrash />
                                                        </Button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card.Body>
                        </Card>
                        )}

                        {openPanel === "details" && (
                            selectedContact ? (
                                <section className="mb-3" aria-label="Selected contact information">
                                    <h2 className="h6 mb-2 panel-heading">Contact Details</h2>
                                    <EmailContactSummaryCard
                                        selectedContact={selectedContact}
                                        emailMessages={emailMessages}
                                        conversation={conversation}
                                    />
                                    <div className="panel-actions d-flex flex-wrap gap-2 mb-3">
                                        <Button
                                            size="sm"
                                            variant="success"
                                            onClick={() =>
                                                navigate("/booking", {
                                                    state: {
                                                        customer: {
                                                            first_name: selectedContact.firstName || "",
                                                            last_name: selectedContact.lastName || "",
                                                            phone: selectedContact.phone || "",
                                                            email: selectedContact.email || "",
                                                        },
                                                    },
                                                })
                                            }
                                        >
                                            Book Appointment
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline-primary"
                                            disabled={sendingInvite || !selectedContact.email}
                                            onClick={handleSendAccountLinkInvitation}
                                        >
                                            {sendingInvite ? "Sending..." : "Send Link Invite"}
                                        </Button>
                                    </div>
                                </section>
                            ) : (
                                <p className="brand-page-note">Select a contact to view details.</p>
                            )
                        )}

                        {openPanel === "documents" && (
                            selectedContact ? (
                                <section className="mb-3" aria-label="Client documents">
                                    <h2 className="h6 mb-2 panel-heading">Documents</h2>
                                    <ContactDocuments
                                        key={selectedContact?._id || "none"}
                                        contactId={selectedContact?._id}
                                    />
                                </section>
                            ) : (
                                <p className="brand-page-note">Select a contact to view documents.</p>
                            )
                        )}

                        <div
                            className="crm-card page-panel-emails-secondary border-0"
                            data-tour="emails-compose"
                        >
                            <div
                                className="d-flex justify-content-between align-items-center"
                                onClick={() => setShowComposer((v) => !v)}
                                style={{ cursor: "pointer", userSelect: "none", padding: "0.75rem 1rem" }}
                            >
                                <span className="fw-semibold" style={{ color: "var(--text-main)" }}>
                                    Send Email
                                </span>
                                <span style={{ color: "var(--text-soft)" }}>
                                    {showComposer ? <FaChevronUp /> : <FaChevronDown />}
                                </span>
                            </div>
                            {showComposer && (
                                <EmailComposer
                                    selectedContact={selectedContact}
                                    emailForm={emailForm}
                                    setEmailForm={setEmailForm}
                                    templates={templates}
                                    emailMessages={emailMessages}
                                    onSendEmail={onSendEmail}
                                />
                            )}
                        </div>
                    </Col>

                    <Col md={4}>
                        <div className="crm-card page-panel-emails border-0">
                            <AddContactForm
                                contactForm={contactForm}
                                setContactForm={setContactForm}
                                onCreateContact={onCreateContact}
                                isEditing={!!editingContact}
                                onCancelEdit={onCancelEditContact}
                                collapsible
                                defaultOpen={false}
                            />
                        </div>
                    </Col>
                </Row>
            </div>
        </AppLayout>
    );
}

export default EmailsPage;
