import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Col, Form, Modal, Row } from "react-bootstrap";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import ContactsList from "../components/ContactsList";
import ContactsTable from "../components/ContactsTable";
import ContactSummaryCard from "../components/ContactSummaryCard";
import ContactDocuments from "../components/ContactDocuments";
import ConversationPanel from "../components/ConversationPanel";
import AddContactForm from "../components/AddContactForm";
import { naturalLanguageSearch, importContacts, fetchContactLists, createContactList, deleteContactList, fetchVisitStats, sendMessage as apiSendMessage, sendEmail as apiSendEmail } from "../api/api";
import { initSearchEngine, searchContactIndices } from "../search/searchEngine";

function ContactsPage({
    theme,
    onToggleTheme,
    alert,
    contacts,
    selectedContact,
    conversation,
    emailMessages,
    loadingConversation,
    messageForm,
    setMessageForm,
    contactForm,
    setContactForm,
    templates,
    editingContact,
    onSelectContact,
    onSendMessage,
    onSendSmsMessage,
    onCreateContact,
    onEditContact,
    onSaveSummaryToNotes,
    onDeleteContact,
    onCancelEditContact,
    onDeleteMessage,
    onDeleteConversation,
    onRefreshData,
}) {
    const [searchTerm, setSearchTerm] = useState("");
    const [aiSearchQuery, setAiSearchQuery] = useState("");
    const [aiSearchLoading, setAiSearchLoading] = useState(false);
    const [aiSearchResult, setAiSearchResult] = useState(null);
    const [activeTag, setActiveTag] = useState("");
    const [contactLists, setContactLists] = useState([]);
    const [activeList, setActiveList] = useState("");
    const [importing, setImporting] = useState(false);
    const fileInputRef = useRef(null);
    const [contactStatusFilter, setContactStatusFilter] = useState("all");
    const [visitStats, setVisitStats] = useState({});
    const [sendingInvite, setSendingInvite] = useState(false);
    const [inviteFeedback, setInviteFeedback] = useState(null);
    const [quickSend, setQuickSend] = useState(null); // { channel: "sms"|"email"|"both", subject, body, sending, error, done }
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        const templateId = location.state?.templateId;
        if (templateId) {
            const tpl = templates.find((t) => t._id === templateId);
            setMessageForm((prev) => ({
                ...prev,
                templateId,
                body: tpl ? tpl.body : prev.body,
            }));
        }
    }, [location.state?.templateId, templates]);

    useEffect(() => {
        fetchContactLists()
            .then((data) => setContactLists(Array.isArray(data) ? data : []))
            .catch(() => setContactLists([]));
        fetchVisitStats()
            .then((data) => setVisitStats(data?.stats || {}))
            .catch(() => setVisitStats({}));
    }, []);

    async function handleImportCsv(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setImporting(true);
        try {
            const text = await file.text();
            const result = await importContacts(text);
            alert(`Imported ${result.created} contacts (${result.skipped} skipped).`);
            // reload contacts via parent? ContactsPage doesn't have loadData. 
            // We'll just reload the page to refresh.
            window.location.reload();
        } catch (error) {
            alert(error.message || "Import failed.");
        } finally {
            setImporting(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    const uniqueTags = useMemo(() => {
        const tags = contacts.flatMap((contact) =>
            (contact.tags || "")
                .split(",")
                .map((tag) => tag.trim())
                .filter(Boolean)
        );

        return [...new Set(tags)];
    }, [contacts]);

    const filteredContacts = useMemo(() => {
        // Rust/WASM-accelerated search (JS fallback if WASM not built yet).
        const searchMatches = searchContactIndices(searchTerm, contacts);

        let base = contacts.filter((contact, idx) => {
            if (!searchMatches.has(idx)) return false;

            if (activeList) {
                const list = contactLists.find((l) => l._id === activeList);
                if (list && Array.isArray(list.contactIds)) {
                    const idSet = new Set(list.contactIds.map(String));
                    if (!idSet.has(String(contact._id))) return false;
                }
            }
            const tags = (contact.tags || "").toLowerCase();

            const matchesTag = activeTag
                ? tags
                    .split(",")
                    .map((tag) => tag.trim())
                    .includes(activeTag.toLowerCase())
                : true;

            const created = contact.createdAt ? new Date(contact.createdAt) : null;
            const now = Date.now();
            const dayMs = 24 * 60 * 60 * 1000;
            let matchesStatus = true;
            if (contactStatusFilter === "recent") {
                matchesStatus = !!created && (now - created.getTime()) <= 30 * dayMs;
            } else if (contactStatusFilter === "inactive") {
                matchesStatus = !created || (now - created.getTime()) > 90 * dayMs;
            } else if (contactStatusFilter === "active") {
                matchesStatus = !!created && (now - created.getTime()) <= 90 * dayMs;
            } else if (contactStatusFilter === "no_visit") {
                // No appointment on record, or last visit over a year ago.
                const stat = visitStats[String(contact._id)];
                const lastVisit = stat?.lastVisit ? new Date(`${stat.lastVisit}T00:00:00`).getTime() : 0;
                matchesStatus = !lastVisit || (now - lastVisit) > 365 * dayMs;
            }

            return matchesTag && matchesStatus;
        });

        if (aiSearchResult && Array.isArray(aiSearchResult.matchedIds)) {
            const idSet = new Set(aiSearchResult.matchedIds.map(String));
            base = base.filter((c) => idSet.has(String(c._id)));
        }

        // Remove duplicate contacts: same normalized email or phone number.
        // Keeps the first occurrence so the list never shows the same person twice.
        const seenKeys = new Set();
        const deduped = [];
        for (const contact of base) {
            const key =
                (contact.email || "").trim().toLowerCase() ||
                (contact.phone || "").trim().toLowerCase();
            if (key) {
                if (seenKeys.has(key)) continue;
                seenKeys.add(key);
            }
            deduped.push(contact);
        }

        return deduped;
    }, [contacts, searchTerm, activeTag, aiSearchResult, contactStatusFilter, activeList, contactLists, visitStats]);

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
                message:
                    "This contact needs an email address before an invitation can be sent.",
            });
            return;
        }

        const confirmed = window.confirm(
            `Send an account-link invitation to ${name} at ${email}? For this local test, use only a dummy contact and email you control.`
        );

        if (!confirmed) return;

        setInviteFeedback(null);
        setSendingInvite(true);

        try {
            const staffToken = localStorage.getItem("token");

            if (!staffToken) {
                throw new Error(
                    "Your staff session is missing. Sign in to the CRM again."
                );
            }

            const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

            if (!apiBase) {
                throw new Error("The CRM API URL is not configured.");
            }

            const response = await fetch(
                `${apiBase}/api/contact-links/${encodeURIComponent(contact._id)}/request`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${staffToken}`,
                    },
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
                message:
                    error.message || "Could not send the account-link invitation.",
            });
        } finally {
            setSendingInvite(false);
        }
    }

    function handleSelectContact(contact) {
        setInviteFeedback(null);
        onSelectContact(contact);
    }

    function openQuickSend(channel) {
        setQuickSend({ channel, subject: "", body: "", sending: false, error: "", done: "" });
    }

    async function handleQuickSend() {
        if (!quickSend || !selectedContact) return;
        const { channel, subject, body } = quickSend;
        const wantsSms = channel === "sms" || channel === "both";
        const wantsEmail = channel === "email" || channel === "both";

        if (!body.trim()) {
            setQuickSend((q) => ({ ...q, error: "Enter a message body." }));
            return;
        }
        if (wantsEmail && !subject.trim()) {
            setQuickSend((q) => ({ ...q, error: "Enter a subject for the email." }));
            return;
        }
        if (wantsSms && !selectedContact.phone) {
            setQuickSend((q) => ({ ...q, error: "This contact has no phone number for texting." }));
            return;
        }
        if (wantsEmail && !selectedContact.email) {
            setQuickSend((q) => ({ ...q, error: "This contact has no email address." }));
            return;
        }

        setQuickSend((q) => ({ ...q, sending: true, error: "" }));
        const sent = [];
        try {
            if (wantsSms) {
                // Route through the same handler as the Messages composer so
                // quick sends refresh conversations, notes, and alerts the
                // same way.
                if (onSendSmsMessage) {
                    await onSendSmsMessage(selectedContact._id, body.trim());
                } else {
                    await apiSendMessage({ contactId: selectedContact._id, body: body.trim() });
                }
                sent.push("text");
            }
            if (wantsEmail) {
                await apiSendEmail({ contactId: selectedContact._id, subject: subject.trim(), body: body.trim() });
                sent.push("email");
            }
            setQuickSend((q) => ({ ...q, sending: false, done: `Sent ${sent.join(" + ")} successfully.` }));
            // Refresh the conversation and email threads for this contact.
            onSelectContact?.(selectedContact);
            setTimeout(() => setQuickSend(null), 1200);
        } catch (e) {
            setQuickSend((q) => ({
                ...q,
                sending: false,
                error: e.message || "Failed to send.",
            }));
        }
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader
                title="Contacts"
                subtitle="Manage contacts and view message conversations."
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

            <Card className="crm-card border-0 mb-3" data-tour="contacts-search">
                <Card.Body>
                    <Form onSubmit={async (e) => {
                        e.preventDefault();
                        if (!aiSearchQuery.trim()) {
                            setAiSearchResult(null);
                            return;
                        }
                        setAiSearchLoading(true);
                        try {
                            const result = await naturalLanguageSearch({
                                query: aiSearchQuery.trim(),
                                contacts,
                            });
                            setAiSearchResult(result);
                        } catch (error) {
                            setAiSearchResult({ matchedIds: [], explanation: "Search failed." });
                        } finally {
                            setAiSearchLoading(false);
                        }
                    }}>
                        <div className="d-flex gap-2">
                            <Form.Control
                                placeholder="AI search: e.g. 'contacts missing email' or 'clients tagged lead'"
                                value={aiSearchQuery}
                                onChange={(e) => setAiSearchQuery(e.target.value)}
                            />
                            <Button type="submit" variant="primary" disabled={aiSearchLoading}>
                                {aiSearchLoading ? "..." : "AI Search"}
                            </Button>
                            {aiSearchResult && (
                                <Button
                                    type="button"
                                    variant="outline-secondary"
                                    onClick={() => {
                                        setAiSearchResult(null);
                                        setAiSearchQuery("");
                                    }}
                                >
                                    Clear
                                </Button>
                            )}
                        </div>
                        {aiSearchResult?.explanation && (
                            <div className="small text-muted mt-1">
                                {aiSearchResult.explanation} — {aiSearchResult.matchedIds?.length || 0} match(es)
                            </div>
                        )}
                    </Form>
                </Card.Body>
            </Card>

            <div className="d-flex flex-wrap gap-2 mb-3 align-items-center">
                <Button size="sm" variant="primary" onClick={() => navigate("/contacts/new")}>
                    + Add Contact
                </Button>
                <select
                    className="form-select form-select-sm"
                    style={{ maxWidth: 160 }}
                    value={contactStatusFilter}
                    onChange={(e) => setContactStatusFilter(e.target.value)}
                >
                    <option value="all">All contacts</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="recent">Recent</option>
                    <option value="no_visit">No visit (1yr+)</option>
                </select>
                {contactStatusFilter === "no_visit" && (
                    <Badge bg="warning" text="dark">
                        {filteredContacts.length} client{filteredContacts.length === 1 ? "" : "s"} haven’t visited in over a year
                    </Badge>
                )}
                <select
                    className="form-select form-select-sm"
                    style={{ maxWidth: 180 }}
                    value={activeList}
                    onChange={(e) => setActiveList(e.target.value)}
                >
                    <option value="">All lists</option>
                    {contactLists.map((list) => (
                        <option key={list._id} value={list._id}>
                            {list.name} ({list.contactIds?.length || 0})
                        </option>
                    ))}
                </select>

                <Button
                    size="sm"
                    variant="outline-secondary"
                    disabled={importing}
                    onClick={() => fileInputRef.current?.click()}
                >
                    {importing ? "Importing..." : "📥 Import CSV"}
                </Button>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    style={{ display: "none" }}
                    onChange={handleImportCsv}
                />

                <Button
                    size="sm"
                    variant={activeTag === "" ? "dark" : "outline-secondary"}
                    onClick={() => setActiveTag("")}
                >
                    All tags
                </Button>

                {uniqueTags.map((tag) => (
                    <Badge
                        key={tag}
                        pill
                        bg={activeTag === tag ? "primary" : "secondary"}
                        className="tag-filter-pill"
                        onClick={() => setActiveTag((prev) => (prev === tag ? "" : tag))}
                        style={{ cursor: "pointer" }}
                    >
                        {tag}
                    </Badge>
                ))}
            </div>

            <Row className="g-4">
                <Col md={12} data-tour="contacts-list">
                    <ContactsTable
                        contacts={filteredContacts}
                        selectedContact={selectedContact}
                        onSelectContact={handleSelectContact}
                        onEditContact={onEditContact}
                        onDeleteContact={onDeleteContact}
                        searchTerm={searchTerm}
                        setSearchTerm={setSearchTerm}
                        onRefresh={onRefreshData}
                    />
                </Col>

                <Col md={8}>
                    <ConversationPanel
                        selectedContact={selectedContact}
                        conversation={conversation}
                        loadingConversation={loadingConversation}
                        messageForm={messageForm}
                        setMessageForm={setMessageForm}
                        templates={templates}
                        onSendMessage={onSendMessage}
                        onDeleteMessage={onDeleteMessage}
                        onDeleteConversation={onDeleteConversation}
                    />

                    {selectedContact && (
                        <Card className="crm-card border-0 mt-3" aria-label="Selected contact information">
                            <Card.Body>
                            <h2 className="h6 mb-2 contact-detail-heading">Contact Details</h2>
                            <div data-tour="contacts-summary">
                                <ContactSummaryCard
                                    selectedContact={selectedContact}
                                    conversation={conversation}
                                    emailMessages={emailMessages}
                                    onSaveSummaryToNotes={onSaveSummaryToNotes}
                                />
                            </div>
                            <div className="d-flex flex-wrap gap-2 mb-3">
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
                                <Button
                                    size="sm"
                                    variant="outline-success"
                                    onClick={() => openQuickSend("sms")}
                                >
                                    Send Text
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline-info"
                                    onClick={() => openQuickSend("email")}
                                >
                                    Send Email
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline-dark"
                                    onClick={() => openQuickSend("both")}
                                >
                                    Send Both
                                </Button>
                            </div>

                            <h2 className="h6 mb-2 contact-detail-heading">Documents</h2>
                            <ContactDocuments
                                key={selectedContact?._id || "none"}
                                contactId={selectedContact?._id}
                            />
                            </Card.Body>
                        </Card>
                    )}
                </Col>

                <Col md={4}>
                    <AddContactForm
data-tour="contacts-add"
                        contactForm={contactForm}
                        setContactForm={setContactForm}
                        onCreateContact={onCreateContact}
                        isEditing={!!editingContact}
                        onCancelEdit={onCancelEditContact}
                    />
                </Col>
            </Row>

            <Modal show={!!quickSend} onHide={() => !quickSend?.sending && setQuickSend(null)} centered>
                <Modal.Header closeButton>
                    <Modal.Title className="h6">
                        Send to {selectedContact ? `${selectedContact.firstName || ""} ${selectedContact.lastName || ""}`.trim() || "contact" : ""}
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {quickSend && (
                        <>
                            <div className="d-flex gap-2 mb-3">
                                {(quickSend.channel === "sms" || quickSend.channel === "both") && (
                                    <Badge bg="success">Text message{quickSend.channel === "both" ? " +" : ""}</Badge>
                                )}
                                {(quickSend.channel === "email" || quickSend.channel === "both") && (
                                    <Badge bg="info">Email{quickSend.channel === "both" ? " +" : ""}</Badge>
                                )}
                                {quickSend.channel === "both" && <Badge bg="dark">Both</Badge>}
                            </div>
                            {(quickSend.channel === "email" || quickSend.channel === "both") && (
                                <Form.Group className="mb-2">
                                    <Form.Label className="small fw-semibold">Subject</Form.Label>
                                    <Form.Control
                                        size="sm"
                                        value={quickSend.subject}
                                        onChange={(e) => setQuickSend((q) => ({ ...q, subject: e.target.value }))}
                                        placeholder="Email subject"
                                    />
                                </Form.Group>
                            )}
                            <Form.Group className="mb-2">
                                <Form.Label className="small fw-semibold">Message</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows={5}
                                    value={quickSend.body}
                                    onChange={(e) => setQuickSend((q) => ({ ...q, body: e.target.value }))}
                                    placeholder={quickSend.channel === "sms" ? "Text message…" : "Message body…"}
                                />
                            </Form.Group>
                            {quickSend.error && <Alert variant="danger" className="py-1 px-2 small mb-2">{quickSend.error}</Alert>}
                            {quickSend.done && <Alert variant="success" className="py-1 px-2 small mb-2">{quickSend.done}</Alert>}
                        </>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="outline-secondary" size="sm" disabled={quickSend?.sending} onClick={() => setQuickSend(null)}>
                        Cancel
                    </Button>
                    <Button variant="primary" size="sm" disabled={quickSend?.sending || !!quickSend?.done} onClick={handleQuickSend}>
                        {quickSend?.sending ? "Sending..." : "Send"}
                    </Button>
                </Modal.Footer>
            </Modal>
        </AppLayout>
    );
}

export default ContactsPage;
