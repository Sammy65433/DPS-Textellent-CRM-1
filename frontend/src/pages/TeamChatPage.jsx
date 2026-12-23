import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Col, Form, ListGroup, Row, Spinner } from "react-bootstrap";
import { FaPaperPlane, FaSearch, FaComments } from "react-icons/fa";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import "../styles/team-chat.css";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const POLL_MS = 8000;

function currentUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function roleLabel(role) {
  if (role === "admin") return "Admin";
  if (role === "secretary") return "Secretary";
  return "Staff";
}

function TeamChatPage({ theme, onToggleTheme }) {
  const me = currentUser();
  const myId = me?.id || me?._id || "";

  const [staff, setStaff] = useState([]);
  const [unread, setUnread] = useState({});
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const bottomRef = useRef(null);
  const selectedRef = useRef(null);
  selectedRef.current = selected;

  const loadStaff = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/internal/chat/staff`, { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) setStaff(data);
    } catch {}
  }, []);

  const loadUnread = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/internal/chat/unread`, { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.bySender) setUnread(data.bySender);
    } catch {}
  }, []);

  const loadConversation = useCallback(async (userId, initial = false) => {
    if (!userId) return;
    if (initial) setLoadingMessages(true);
    try {
      const res = await fetch(`${API_URL}/api/internal/chat/conversation/${userId}`, {
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) setMessages(data);
    } catch {
    } finally {
      if (initial) setLoadingMessages(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadStaff();
    loadUnread();
  }, [loadStaff, loadUnread]);

  // Auto-select first teammate once staff loads
  useEffect(() => {
    if (selected || !staff.length) return;
    const first = staff.find((s) => String(s.id) !== String(myId)) || staff[0];
    if (first) setSelected(first);
  }, [staff, selected, myId]);

  // Load conversation when selection changes
  useEffect(() => {
    if (!selected) return;
    setMessages([]);
    loadConversation(selected.id, true);
  }, [selected, loadConversation]);

  // Polling: unread counts + open conversation
  useEffect(() => {
    const interval = setInterval(() => {
      loadUnread();
      if (selectedRef.current) loadConversation(selectedRef.current.id);
    }, POLL_MS);
    return () => clearInterval(interval);
  }, [loadUnread, loadConversation]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function handleSend(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selected || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/internal/chat/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ recipientId: selected.id, body: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not send message.");
      setDraft("");
      setMessages((prev) => [...prev, data]);
      loadUnread();
    } catch (err) {
      setError(err.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  const teammates = staff.filter((s) => String(s.id) !== String(myId));
  const filtered = teammates.filter((s) => {
    const q = search.toLowerCase();
    return !q || s.name?.toLowerCase().includes(q) || s.email?.toLowerCase().includes(q);
  });

  return (
    <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
      <div className="brand-page-bg">
        <PageHeader
          title="Team Chat"
          subtitle="Instant messages between DPS staff — private to your team, never sent to clients."
        />
        {error && <Alert variant="danger">{error}</Alert>}

        <Row className="g-3">
          <Col md={4}>
            <Card className="crm-card border-0">
              <Card.Header className="card-header-clean">
                <span className="d-flex align-items-center gap-2">
                  <FaComments /> Team members
                  <Badge bg="secondary">{teammates.length}</Badge>
                </span>
              </Card.Header>
              <Card.Body className="p-2">
                <div className="d-flex mb-2">
                  <FaSearch className="me-2 text-muted mt-2" />
                  <Form.Control
                    size="sm"
                    placeholder="Search staff"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
                  {filtered.length === 0 ? (
                    <p className="text-muted small text-center mt-3">No teammates found.</p>
                  ) : (
                    filtered.map((s) => {
                      const count = unread[String(s.id)] || 0;
                      const active = selected?.id === s.id;
                      return (
                        <div
                          key={s.id}
                          className={`team-chat-user ${active ? "active" : ""}`}
                          onClick={() => setSelected(s)}
                        >
                          <div
                            className="team-chat-avatar"
                            style={{ background: active ? "#0f5c54" : "#64748b" }}
                          >
                            {(s.name?.[0] || "?").toUpperCase()}
                          </div>
                          <div className="flex-grow-1 min-width-0">
                            <div className="team-chat-user-name">{s.name}</div>
                            <div className="team-chat-user-role">{roleLabel(s.role)}</div>
                          </div>
                          {count > 0 && <Badge bg="danger">{count}</Badge>}
                        </div>
                      );
                    })
                  )}
                </div>
              </Card.Body>
            </Card>
          </Col>

          <Col md={8}>
            <Card className="crm-card border-0 d-flex flex-column" style={{ minHeight: "70vh" }}>
              <Card.Header className="card-header-clean d-flex align-items-center gap-2">
                {selected ? (
                  <>
                    <div
                      className="team-chat-avatar"
                      style={{ background: "#0f5c54", width: 32, height: 32, fontSize: "0.85rem" }}
                    >
                      {(selected.name?.[0] || "?").toUpperCase()}
                    </div>
                    <div>
                      <div className="fw-semibold">{selected.name}</div>
                      <small className="text-muted">{selected.email}</small>
                    </div>
                  </>
                ) : (
                  <span className="text-muted">Select a teammate to start chatting</span>
                )}
              </Card.Header>

              <Card.Body className="team-chat-messages">
                {!selected ? (
                  <p className="text-muted text-center mt-5">Pick someone on the left to message.</p>
                ) : loadingMessages ? (
                  <div className="text-center mt-5"><Spinner animation="border" size="sm" /></div>
                ) : messages.length === 0 ? (
                  <p className="text-muted text-center mt-5">No messages yet — say hello!</p>
                ) : (
                  messages.map((m) => {
                    const mine = String(m.senderId) === String(myId);
                    return (
                      <div key={m.id} className={`team-chat-msg ${mine ? "mine" : "theirs"}`}>
                        {!mine && <div className="team-chat-msg-sender">{m.senderName}</div>}
                        <div className="team-chat-bubble">{m.body}</div>
                        <div className="team-chat-msg-time">
                          {new Date(m.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </Card.Body>

              {selected && (
                <Card.Footer>
                  <Form onSubmit={handleSend} className="d-flex gap-2">
                    <Form.Control
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={`Message ${selected.name}...`}
                      maxLength={2000}
                      disabled={sending}
                    />
                    <Button type="submit" variant="primary" disabled={sending || !draft.trim()}>
                      {sending ? <Spinner animation="border" size="sm" /> : <FaPaperPlane />}
                    </Button>
                  </Form>
                </Card.Footer>
              )}
            </Card>
          </Col>
        </Row>
      </div>
    </AppLayout>
  );
}

export default TeamChatPage;
