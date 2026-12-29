import { useEffect, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { FaCommentDots, FaPaperPlane, FaTimes, FaUserCog } from "react-icons/fa";
import {
    fetchSupportMessages,
    sendSupportMessage,
    sendSupportReply,
} from "../api/api";

const POLL_MS = 15000;

function isAdmin() {
    try {
        return JSON.parse(localStorage.getItem("user") || "null")?.role === "admin";
    } catch {
        return false;
    }
}

function formatTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return sameDay
        ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : d.toLocaleDateString([], { month: "short", day: "numeric" }) +
              " " +
              d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function SupportChatWidget() {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [devMode, setDevMode] = useState(false);
    const bottomRef = useRef(null);
    const admin = isAdmin();

    async function load(silent = true) {
        try {
            const data = await fetchSupportMessages();
            setMessages(Array.isArray(data) ? data : []);
            setError("");
        } catch (e) {
            if (!silent) setError(e.message || "Could not load messages.");
        }
    }

    useEffect(() => {
        load();
        // light polling so replies from the developer appear without refresh
        const id = setInterval(() => {
            if (open) load();
        }, POLL_MS);
        const openHandler = () => setOpen(true);
        window.addEventListener("dps:open-support-chat", openHandler);
        return () => {
            clearInterval(id);
            window.removeEventListener("dps:open-support-chat", openHandler);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, open]);

    async function handleSend(event) {
        event.preventDefault();
        const body = text.trim();
        if (!body || sending) return;
        setSending(true);
        setError("");
        try {
            const saved = devMode && admin
                ? await sendSupportReply({ text: body })
                : await sendSupportMessage({ text: body, page: window.location.pathname });
            setMessages((prev) => [...prev, saved]);
            setText("");
        } catch (e) {
            setError(e.message || "Could not send message.");
        } finally {
            setSending(false);
        }
    }

    return (
        <div className="support-widget">
            {open && (
                <div className="support-widget__panel crm-card border-0">
                    <div className="support-widget__header">
                        <div>
                            <div className="fw-semibold">Developer Support</div>
                            <div className="small text-muted">
                                {devMode && admin ? "Replying as developer" : "Message the developer"}
                            </div>
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            {admin && (
                                <Button
                                    size="sm"
                                    variant={devMode ? "warning" : "outline-secondary"}
                                    onClick={() => setDevMode((v) => !v)}
                                    title="Toggle developer reply mode"
                                >
                                    <FaUserCog className="me-1" />
                                    {devMode ? "Dev" : "Staff"}
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="link"
                                className="text-muted p-0"
                                onClick={() => setOpen(false)}
                                aria-label="Close"
                            >
                                <FaTimes />
                            </Button>
                        </div>
                    </div>
                    <div className="support-widget__messages">
                        {messages.length === 0 && (
                            <p className="text-muted small text-center my-3">
                                No messages yet. Say hi if something needs fixing.
                            </p>
                        )}
                        {messages.map((m) => {
                            const mine = devMode && admin ? !m.fromStaff : !!m.fromStaff;
                            return (
                                <div
                                    key={m._id}
                                    className={`support-widget__msg ${mine ? "support-widget__msg--mine" : ""}`}
                                >
                                    <div className="support-widget__bubble">
                                        {!mine && (
                                            <div className="support-widget__sender">
                                                {m.fromStaff ? m.senderName : "Developer"}
                                            </div>
                                        )}
                                        <div>{m.text}</div>
                                        <div className="support-widget__time">{formatTime(m.createdAt)}</div>
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={bottomRef} />
                    </div>
                    {error && <div className="text-danger small px-3 pb-1">{error}</div>}
                    <Form onSubmit={handleSend} className="support-widget__input">
                        <Form.Control
                            size="sm"
                            placeholder={devMode && admin ? "Reply as developer…" : "Type a message…"}
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            maxLength={2000}
                        />
                        <Button type="submit" size="sm" variant="primary" disabled={sending || !text.trim()}>
                            <FaPaperPlane />
                        </Button>
                    </Form>
                </div>
            )}
            <button
                type="button"
                className={`support-widget__fab ${open ? "support-widget__fab--open" : ""}`}
                onClick={() => setOpen((v) => !v)}
                aria-label="Developer support chat"
            >
                {open ? <FaTimes /> : <FaCommentDots />}
            </button>
        </div>
    );
}
