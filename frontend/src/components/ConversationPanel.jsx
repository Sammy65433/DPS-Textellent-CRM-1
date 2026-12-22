import { useEffect, useState } from "react";
import { Card, Badge, Spinner, Form, Button } from "react-bootstrap";
import { FaPaperPlane, FaTrash, FaMagic, FaImage } from "react-icons/fa";
import { getSmartReplies, fetchMedia, polishMessage } from "../api/api";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const MAX_ATTACHMENTS = 5;

function isImageMedia(m) {
    if (m?.mimeType?.startsWith("image/")) return true;
    return /\.(png|jpe?g|gif|webp)$/i.test(m?.filename || "");
}

function mediaIdOf(item) {
    return typeof item === "string" ? item : item?._id;
}

function ConversationPanel({
    selectedContact,
    conversation,
    loadingConversation,
    messageForm,
    setMessageForm,
    templates,
    onSendMessage,
    onDeleteMessage,
    onDeleteConversation,
}) {
    const [smartReplies, setSmartReplies] = useState([]);
    const [loadingReplies, setLoadingReplies] = useState(false);
    const [polishing, setPolishing] = useState(false);
    const [sentMsg, setSentMsg] = useState("");
    const [mediaItems, setMediaItems] = useState([]);

    useEffect(() => {
        fetchMedia()
            .then((data) => setMediaItems((Array.isArray(data) ? data : []).filter(isImageMedia)))
            .catch(() => setMediaItems([]));
    }, []);

    async function loadSmartReplies() {
        if (!selectedContact) return;
        setLoadingReplies(true);
        try {
            const result = await getSmartReplies({
                contact: selectedContact,
                messages: conversation,
            });
            setSmartReplies(Array.isArray(result.suggestions) ? result.suggestions : []);
        } catch {
            setSmartReplies([]);
        } finally {
            setLoadingReplies(false);
        }
    }

    async function handlePolish() {
        const text = (messageForm.body || "").trim();
        if (!text || polishing) return;
        setPolishing(true);
        try {
            const result = await polishMessage({
                text,
                channel: "sms",
                contactName: selectedContact
                    ? `${selectedContact.firstName || ""} ${selectedContact.lastName || ""}`.trim()
                    : "",
            });
            if (result?.text) {
                setMessageForm((prev) => ({ ...prev, body: result.text }));
            }
        } catch {
            // polish is best-effort — leave the draft untouched on failure
        } finally {
            setPolishing(false);
        }
    }

    return (
        <Card className="crm-card border-0">
            <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                <div>
                    Conversation
                    {selectedContact && (
                        <Badge bg="secondary" className="ms-2">
                            {selectedContact.firstName} {selectedContact.lastName}
                        </Badge>
                    )}
                </div>

                {selectedContact && (
                    <Button
                        size="sm"
                        variant="outline-danger"
                        onClick={() => onDeleteConversation(selectedContact._id)}
                    >
                        Delete All
                    </Button>
                )}
            </Card.Header>

            <Card.Body className="conversation-body">
                {!selectedContact ? (
                    <p className="conversation-empty">
                        Select a contact to view messages.
                    </p>
                ) : loadingConversation ? (
                    <Spinner animation="border" />
                ) : (
                    <div className="message-stack">
                        {conversation.map(msg => (
                            <div
                                key={msg._id}
                                className={`message-row ${msg.direction === "outbound" ? "outbound" : "inbound"
                                    }`}
                            >
                                <div
                                    className={`message-bubble ${msg.direction === "outbound" ? "outbound" : "inbound"
                                        }`}
                                >
                                    {Array.isArray(msg.mediaIds) && msg.mediaIds.length > 0 && (
                                        <div className="d-flex flex-wrap gap-1 mb-1">
                                            {msg.mediaIds.map((item) => {
                                                const id = mediaIdOf(item);
                                                return id ? (
                                                    <a
                                                        key={id}
                                                        href={`${API_URL}/api/media/${id}/file`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    >
                                                        <img
                                                            src={`${API_URL}/api/media/${id}/file`}
                                                            alt={item?.filename || "attachment"}
                                                            style={{
                                                                width: 120,
                                                                height: 120,
                                                                objectFit: "cover",
                                                                borderRadius: 8,
                                                            }}
                                                        />
                                                    </a>
                                                ) : null;
                                            })}
                                        </div>
                                    )}
                                    <div className="message-text">{msg.body}</div>
                                    <div className="message-meta d-flex justify-content-between align-items-center">
                                        <span>
                                            {msg.direction} •{" "}
                                            {new Date(msg.createdAt).toLocaleString()}
                                            {(msg.direction === "outbound" || msg.isCall) && msg.status && (
                                                <span className="ms-2">
                                                    • {msg.status}
                                                    {msg.deliveredAt
                                                        ? ` • delivered ${new Date(msg.deliveredAt).toLocaleString()}`
                                                        : ""}
                                                    {msg.failedAt
                                                        ? ` • failed ${new Date(msg.failedAt).toLocaleString()}`
                                                        : ""}
                                                </span>
                                            )}
                                        </span>
                                        {!msg.isCall && (
                                            <Button
                                                size="sm"
                                                variant="link"
                                                className="message-delete-btn"
                                                onClick={() => onDeleteMessage(msg._id)}
                                            >
                                                <FaTrash />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card.Body>

            <Card.Footer className="conversation-footer">
                {selectedContact && (
                    <div className="mb-2">
                        <Button
                            size="sm"
                            variant="outline-primary"
                            data-tour="contacts-suggest-replies"
                            disabled={loadingReplies}
                            onClick={loadSmartReplies}
                        >
                            {loadingReplies ? "Generating..." : "✨ Suggest Replies"}
                        </Button>
                        <Button
                            size="sm"
                            variant="outline-secondary"
                            className="ms-1"
                            disabled={polishing || !(messageForm.body || "").trim()}
                            onClick={handlePolish}
                            title="AI-rewrite your draft for clarity and tone"
                        >
                            {polishing ? "Polishing..." : "✨ Polish"}
                        </Button>
                        {smartReplies.length > 0 && (
                            <div className="d-flex flex-wrap gap-1 mt-2">
                                {smartReplies.map((reply, idx) => (
                                    <Button
                                        key={idx}
                                        size="sm"
                                        variant="outline-secondary"
                                        onClick={() =>
                                            setMessageForm((prev) => ({ ...prev, body: reply }))
                                        }
                                    >
                                        {reply}
                                    </Button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {sentMsg && (
                    <div className="alert alert-success py-1 px-2 small mb-2">{sentMsg}</div>
                )}

                <Form onSubmit={async (e) => { await onSendMessage(e); setSentMsg("Message sent! ✅"); setTimeout(() => setSentMsg(""), 4000); }}>
                    <Form.Select
                        className="mb-2 template-select-compact"
                        value={messageForm.templateId}
                        onChange={e => {
                            const selectedId = e.target.value;
                            const selectedTemplate = templates.find(
                                template => template._id === selectedId
                            );

                            setMessageForm(prev => ({
                                ...prev,
                                templateId: selectedId,
                                body: selectedTemplate ? selectedTemplate.body : prev.body,
                            }));
                        }}
                    >
                        <option value="">Choose template (optional)</option>
                        {templates.map(template => (
                            <option key={template._id} value={template._id}>
                                {template.name}
                            </option>
                        ))}
                    </Form.Select>

                    {mediaItems.length > 0 && (
                        <div className="mb-2">
                            <div className="small text-muted mb-1 d-flex align-items-center gap-1">
                                <FaImage /> Attach photo (MMS)
                                {(messageForm.mediaIds?.length || 0) > 0 && (
                                    <span className="text-primary">
                                        — {(messageForm.mediaIds?.length || 0)}/{MAX_ATTACHMENTS} selected
                                    </span>
                                )}
                            </div>
                            <div
                                className="d-flex gap-1 overflow-auto pb-1"
                                style={{ maxHeight: 76 }}
                            >
                                {mediaItems.map((m) => {
                                    const attached = (messageForm.mediaIds || []).includes(m._id);
                                    const limitReached =
                                        !attached && (messageForm.mediaIds?.length || 0) >= MAX_ATTACHMENTS;
                                    return (
                                        <img
                                            key={m._id}
                                            src={`${API_URL}/api/media/${m._id}/file`}
                                            alt={m.filename}
                                            title={m.filename}
                                            onClick={() => {
                                                if (limitReached) return;
                                                setMessageForm((prev) => ({
                                                    ...prev,
                                                    mediaIds: attached
                                                        ? (prev.mediaIds || []).filter((id) => id !== m._id)
                                                        : [...(prev.mediaIds || []), m._id],
                                                }));
                                            }}
                                            style={{
                                                width: 64,
                                                height: 64,
                                                objectFit: "cover",
                                                borderRadius: 8,
                                                cursor: limitReached ? "not-allowed" : "pointer",
                                                opacity: attached ? 1 : limitReached ? 0.4 : 0.75,
                                                outline: attached ? "2px solid #0d6efd" : "none",
                                                flexShrink: 0,
                                            }}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <Form.Control
                        as="textarea"
                        rows={3}
                        className="message-textarea-compact"
                        placeholder="Type your message (or attach a photo)"
                        value={messageForm.body}
                        onChange={e =>
                            setMessageForm(prev => ({
                                ...prev,
                                body: e.target.value,
                            }))
                        }
                    />

                    <div className="d-flex justify-content-end mt-2">
                        <Button type="submit" variant="dark">
                            <FaPaperPlane className="me-2" />
                            Send
                        </Button>
                    </div>
                </Form>
            </Card.Footer>
        </Card>
    );
}

export default ConversationPanel;
