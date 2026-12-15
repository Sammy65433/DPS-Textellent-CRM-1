import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Col, Form, ListGroup, Row, Spinner } from "react-bootstrap";
import { FaSearch, FaTimes, FaChevronDown, FaChevronUp } from "react-icons/fa";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import ConversationPanel from "../components/ConversationPanel";
import ContactSummaryCard from "../components/ContactSummaryCard";
import ContactDocuments from "../components/ContactDocuments";

function MessagesPage({
    theme,
    onToggleTheme,
    alert,
    contacts = [],
    messages = [],
    selectedContact,
    conversation,
    emailMessages = [],
    loadingConversation,
    messageForm,
    setMessageForm,
    templates,
    onSendMessage,
    onDeleteMessage,
    onDeleteConversation,
    onSelectContact,
    onSaveSummaryToNotes,
}) {
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("all");
    const [showRecent, setShowRecent] = useState(false);
    const [showConversations, setShowConversations] = useState(true);
    const [openPanel, setOpenPanel] = useState("conversation");
    const didAutoSelect = useRef(false);

    useEffect(() => {
        if (didAutoSelect.current || selectedContact || contacts.length === 0 || !onSelectContact) return;
        didAutoSelect.current = true;
        const withMessages = contacts.find((c) =>
            messages.some((m) => String(m.contactId?._id || m.contactId) === String(c._id))
        );
        onSelectContact(withMessages || contacts[0]);
    }, [contacts, messages, selectedContact, onSelectContact]);

    const recentMessages = useMemo(
        () =>
            [...messages]
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .slice(0, 10),
        [messages]
    );

    function openMessageContact(msg) {
        const contact = msg.contactId;
        if (contact && contact._id && onSelectContact) {
            onSelectContact(contact);
        }
    }

    const filteredContacts = useMemo(() => {
        const q = search.toLowerCase().trim();
        return contacts.filter((c) => {
            const name = `${c.firstName || ""} ${c.lastName || ""}`.toLowerCase();
            const phone = (c.phone || "").toLowerCase();
            const matches = !q || name.includes(q) || phone.includes(q);
            // filter by has messages
            const hasMsg = messages.some((m) => String(m.contactId?._id || m.contactId) === String(c._id));
            if (filter === "unread" || filter === "incoming" || filter === "unanswered") {
                // approximate: contacts with messages
                return matches && hasMsg;
            }
            return matches;
        });
    }, [contacts, messages, search, filter]);

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <div className="brand-page-bg">
            <PageHeader title="Messages" subtitle="View and send SMS conversations with contacts." />
            {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}

            <Card className="crm-card border-0 mb-3" data-tour="messages-recent">
                <Card.Header
                    className="card-header-clean d-flex justify-content-between align-items-center"
                    style={{ cursor: "pointer", userSelect: "none" }}
                    onClick={() => setShowRecent((v) => !v)}
                >
                    <span className="d-flex align-items-center gap-2">
                        Recent Messages
                        <Badge bg="secondary">{recentMessages.length}</Badge>
                    </span>
                    {showRecent ? <FaChevronUp /> : <FaChevronDown />}
                </Card.Header>
                {showRecent && (
                <div>
                <ListGroup variant="flush" style={{ maxHeight: "280px", overflowY: "auto" }}>
                    {recentMessages.length === 0 ? (
                        <ListGroup.Item>No messages yet.</ListGroup.Item>
                    ) : (
                        recentMessages.map((msg) => {
                            const contact = msg.contactId;
                            const clickable = !!(contact && contact._id);
                            return (
                                <ListGroup.Item
                                    key={msg._id}
                                    onClick={() => openMessageContact(msg)}
                                    style={clickable ? { cursor: "pointer" } : undefined}
                                >
                                    <div className="d-flex justify-content-between align-items-start gap-2">
                                        <div className="flex-grow-1">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="fw-semibold">
                                                    {contact?.firstName
                                                        ? `${contact.firstName} ${contact.lastName || ""}`
                                                        : msg.direction === "inbound"
                                                          ? msg.fromPhone
                                                          : msg.toPhone}
                                                </span>
                                                <Badge bg={msg.direction === "inbound" ? "info" : "primary"}>
                                                    {msg.direction}
                                                </Badge>
                                            </div>
                                            <div style={{ overflowWrap: "anywhere" }}>{msg.body}</div>
                                            <small className="text-muted">
                                                {new Date(msg.createdAt).toLocaleString()}
                                            </small>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline-danger"
                                            className="py-0 px-2"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onDeleteMessage?.(msg._id);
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

            <Row className="g-3">
                {/* Left: conversation list */}
                <Col md={4}>
                    <Card className="crm-card border-0">
                        <Card.Header
                            className="card-header-clean d-flex justify-content-between align-items-center"
                            style={{ cursor: "pointer", userSelect: "none" }}
                            onClick={() => setShowConversations((v) => !v)}
                        >
                            <span className="d-flex align-items-center gap-2">
                                Conversations
                                <span className="badge bg-secondary">{filteredContacts.length}</span>
                            </span>
                            {showConversations ? <FaChevronUp /> : <FaChevronDown />}
                        </Card.Header>
                        {showConversations && (
                        <Card.Body className="p-2">
                            <div className="d-flex gap-1 mb-2 flex-wrap">
                                {["all", "unread", "incoming", "unanswered"].map((f) => (
                                    <Button
                                        key={f}
                                        size="sm"
                                        variant={filter === f ? "primary" : "outline-secondary"}
                                        onClick={() => setFilter(f)}
                                    >
                                        {f.charAt(0).toUpperCase() + f.slice(1)}
                                    </Button>
                                ))}
                            </div>
                            <div className="d-flex mb-2">
                                <FaSearch className="me-2 text-muted mt-2" />
                                <Form.Control
                                    size="sm"
                                    placeholder="Search contacts or phone"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                                {search && (
                                    <Button size="sm" variant="outline-secondary" onClick={() => setSearch("")} className="ms-1">
                                        <FaTimes />
                                    </Button>
                                )}
                            </div>
                            <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
                                {filteredContacts.length === 0 ? (
                                    <p className="text-muted small text-center mt-3">No conversations found.</p>
                                ) : (
                                    filteredContacts.map((c) => (
                                        <div
                                            key={c._id}
                                            className={`p-2 mb-1 rounded ${selectedContact?._id === c._id ? "bg-primary text-white" : "crm-soft-surface"}`}
                                            style={{ cursor: "pointer" }}
                                            onClick={() => onSelectContact(c)}
                                        >
                                            <div className="fw-semibold small">
                                                {c.firstName} {c.lastName}
                                            </div>
                                            <div className="small" style={{ opacity: 0.8 }}>
                                                {c.phone}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </Card.Body>
                        )}
                    </Card>
                </Col>

                {/* Middle: conversation + contact details */}
                <Col md={8}>
                    <div className="panel-tabs d-flex gap-2 mb-3 flex-wrap">
                        {[
                            ["conversation", "Conversation"],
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

                    {openPanel === "conversation" && (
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
                    )}

                    {openPanel === "details" && (
                        selectedContact ? (
                            <section aria-label="Selected contact information">
                                <h2 className="h6 mb-2 panel-heading">Contact Details</h2>
                                <ContactSummaryCard
                                    selectedContact={selectedContact}
                                    conversation={conversation}
                                    emailMessages={emailMessages}
                                    onSaveSummaryToNotes={onSaveSummaryToNotes}
                                />
                            </section>
                        ) : (
                            <p className="brand-page-note">Select a contact to view details.</p>
                        )
                    )}

                    {openPanel === "documents" && (
                        selectedContact ? (
                            <section aria-label="Client documents">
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
                </Col>
            </Row>
            </div>
        </AppLayout>
    );
}

export default MessagesPage;
