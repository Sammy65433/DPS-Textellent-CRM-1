import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Form,
  Row,
  Spinner,
} from "react-bootstrap";
import { FaChevronDown, FaChevronUp, FaPhone, FaPhoneSlash, FaSearch, FaUser } from "react-icons/fa";
import { Link } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { fetchVoiceCalls } from "../api/api";

function formatPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone || "Unknown number";
}

function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return "";
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return m ? `${m}m ${rem}s` : `${rem}s`;
}

function contactName(call) {
  const c = call.contactId;
  if (c && typeof c === "object") {
    const name = [c.firstName, c.lastName].filter(Boolean).join(" ").trim();
    if (name) return name;
    if (c.phone) return formatPhone(c.phone);
  }
  return "";
}

function VoiceMessagesPage({ theme, onToggleTheme }) {
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all"); // all | messages | priority | unmatched
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetchVoiceCalls()
      .then((data) => {
        if (!cancelled) setCalls(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Failed to load calls.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calls.filter((call) => {
      if (filter === "messages" && !call.message && !call.summary) return false;
      if (filter === "priority" && !call.priority) return false;
      if (filter === "unmatched" && call.contactId) return false;
      if (!q) return true;
      const haystack = [
        call.fromPhone,
        contactName(call),
        call.message,
        call.summary,
        call.transcript,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [calls, search, filter]);

  function toggle(id) {
    setExpanded((current) => ({ ...current, [id]: !current[id] }));
  }

  return (
    <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
      <PageHeader
        title="Voice Messages"
        subtitle="Calls answered by the AI receptionist — messages, transcripts, and caller details."
      />

      <Card className="mb-3" data-tour="voice-filters">
        <Card.Body className="d-flex flex-wrap gap-2 align-items-center">
          <div className="d-flex align-items-center gap-2 flex-grow-1" style={{ minWidth: 220 }}>
            <FaSearch className="text-muted" />
            <Form.Control
              size="sm"
              placeholder="Search name, phone, message, or transcript…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Form.Select
            size="sm"
            style={{ width: "auto" }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All calls</option>
            <option value="messages">With messages</option>
            <option value="priority">Priority / urgent</option>
            <option value="unmatched">Unknown callers</option>
          </Form.Select>
          <Button
            size="sm"
            variant="outline-secondary"
            onClick={() => {
              setLoading(true);
              fetchVoiceCalls()
                .then((data) => setCalls(Array.isArray(data) ? data : []))
                .catch((err) => setError(err.message))
                .finally(() => setLoading(false));
            }}
          >
            Refresh
          </Button>
        </Card.Body>
      </Card>

      {error && <Alert variant="danger">{error}</Alert>}

      {loading ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : visible.length === 0 ? (
        <Card>
          <Card.Body className="text-center text-muted py-5">
            <FaPhoneSlash size={28} className="mb-2 d-block mx-auto" />
            {calls.length === 0
              ? "No calls yet. Calls to your Twilio number will show up here after the AI receptionist answers them."
              : "No calls match the current filter."}
          </Card.Body>
        </Card>
      ) : (
        <div className="d-flex flex-column gap-3">
          {visible.map((call) => {
            const id = String(call._id);
            const name = contactName(call);
            const open = Boolean(expanded[id]);
            const duration = formatDuration(call.durationSec);
            return (
              <Card key={id} data-tour="voice-call-card">
                <Card.Body>
                  <div className="d-flex flex-wrap align-items-start justify-content-between gap-2">
                    <div>
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <FaPhone className="text-success" />
                        <strong>{formatPhone(call.fromPhone)}</strong>
                        {name && (
                          <Badge bg="primary" className="d-inline-flex align-items-center gap-1">
                            <FaUser size={10} /> {name}
                          </Badge>
                        )}
                        {call.priority && <Badge bg="danger">URGENT</Badge>}
                        {call.contactId ? null : (
                          <Badge bg="secondary">Unknown caller</Badge>
                        )}
                        {duration && <Badge bg="light" text="dark">{duration}</Badge>}
                      </div>
                      <div className="text-muted small mt-1">
                        {formatDate(call.createdAt)}
                        {call.status ? ` · ${call.status}` : ""}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline-secondary"
                      onClick={() => toggle(id)}
                    >
                      {open ? <FaChevronUp /> : <FaChevronDown />} Transcript
                    </Button>
                  </div>

                  {call.message && (
                    <p className="mt-3 mb-1">
                      <strong>Message:</strong> {call.message}
                    </p>
                  )}
                  {call.summary && (
                    <p className="text-muted mb-1">
                      <strong>Summary:</strong> {call.summary}
                    </p>
                  )}
                  {!call.message && !call.summary && call.transcript && (
                    <p className="text-muted fst-italic mb-1">
                      No message was captured — transcript below.
                    </p>
                  )}

                  {open && call.transcript && (
                    <pre
                      className="mt-3 p-3 bg-light rounded small"
                      style={{ whiteSpace: "pre-wrap", maxHeight: 320, overflowY: "auto" }}
                    >
                      {call.transcript}
                    </pre>
                  )}
                </Card.Body>
              </Card>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}

export default VoiceMessagesPage;
