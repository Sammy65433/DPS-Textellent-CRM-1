import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Col, Form, Row, Spinner, Table } from "react-bootstrap";
import { FaReceipt, FaTrash } from "react-icons/fa";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import {
  fetchContacts,
  fetchPayments,
  createPayment,
  sendPaymentReceipt,
  deletePayment,
} from "../api/api";

const METHODS = [
  { value: "venmo", label: "Venmo (@DPSTax)" },
  { value: "cash_app", label: "Cash App ($DPSTAX1811)" },
  { value: "zelle", label: "Zelle (862-766-1725)" },
  { value: "apple_pay", label: "Apple Pay (862-766-1725)" },
  { value: "cash", label: "Cash" },
  { value: "check", label: "Check" },
  { value: "other", label: "Other" },
];

const METHOD_LABELS = Object.fromEntries(METHODS.map((m) => [m.value, m.label]));

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function PaymentsPage({ theme, onToggleTheme, alert }) {
  const [contacts, setContacts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    contactId: "",
    amount: "",
    method: "venmo",
    paidAt: todayInput(),
    note: "",
    sendReceipt: "none",
  });

  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [contactData, paymentData] = await Promise.all([
        fetchContacts(),
        fetchPayments(),
      ]);
      setContacts(Array.isArray(contactData) ? contactData : []);
      setPayments(Array.isArray(paymentData) ? paymentData : []);
    } catch (e) {
      setError(e.message || "Failed to load payments.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contactName = (payment) => {
    const c = payment.contactId;
    if (c && typeof c === "object") {
      return `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.phone || "Unknown";
    }
    return "Unknown contact";
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return payments.filter((p) => {
      if (methodFilter !== "all" && p.method !== methodFilter) return false;
      if (!q) return true;
      const name = contactName(p).toLowerCase();
      return (
        name.includes(q) ||
        (p.receiptNumber || "").toLowerCase().includes(q) ||
        (p.note || "").toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments, search, methodFilter]);

  const totalCollected = useMemo(
    () => filtered.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [filtered]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const result = await createPayment({
        contactId: form.contactId,
        amount: Number(form.amount),
        method: form.method,
        paidAt: form.paidAt || undefined,
        note: form.note,
        sendReceipt: form.sendReceipt,
      });

      const delivery = result?.delivery || {};
      const sentBits = [];
      if (delivery.email?.ok) sentBits.push("email");
      if (delivery.sms?.ok) sentBits.push("text");
      setNotice(
        `Payment ${result?.payment?.receiptNumber || ""} recorded.` +
          (sentBits.length ? ` Receipt sent via ${sentBits.join(" + ")}.` : "")
      );

      setForm((prev) => ({ ...prev, amount: "", note: "", sendReceipt: "none" }));
      await load();
    } catch (err) {
      setError(err.message || "Failed to record payment.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendReceipt(payment, channel) {
    setError("");
    setNotice("");
    try {
      await sendPaymentReceipt(payment._id, channel);
      setNotice(`Receipt ${payment.receiptNumber} sent.`);
      await load();
    } catch (err) {
      setError(err.message || "Failed to send receipt.");
    }
  }

  async function handleDelete(payment) {
    if (!window.confirm(`Delete payment ${payment.receiptNumber}?`)) return;
    try {
      await deletePayment(payment._id);
      setPayments((prev) => prev.filter((p) => p._id !== payment._id));
    } catch (err) {
      setError(err.message || "Failed to delete payment.");
    }
  }

  return (
    <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
      <PageHeader
        title="Payments & Receipts"
        subtitle="Record client payments (Venmo, Cash App, Zelle, Apple Pay, cash, check) and send receipts by email or text."
      />
      {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}
      {error && <Alert variant="danger">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      <Row className="g-4">
        <Col md={4}>
          <Card className="crm-card border-0">
            <Card.Header className="card-header-clean d-flex align-items-center gap-2">
              <FaReceipt /> Record Payment
            </Card.Header>
            <Card.Body>
              <Form onSubmit={handleSubmit}>
                <Form.Group className="mb-2">
                  <Form.Label className="small fw-semibold">Client</Form.Label>
                  <Form.Select
                    required
                    value={form.contactId}
                    onChange={(e) => setForm((p) => ({ ...p, contactId: e.target.value }))}
                  >
                    <option value="">Select contact…</option>
                    {contacts.map((c) => (
                      <option key={c._id} value={c._id}>
                        {`${c.firstName || ""} ${c.lastName || ""}`.trim() || c.phone}
                        {c.phone ? ` — ${c.phone}` : ""}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Row className="g-2 mb-2">
                  <Col xs={6}>
                    <Form.Label className="small fw-semibold">Amount ($)</Form.Label>
                    <Form.Control
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={form.amount}
                      onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                    />
                  </Col>
                  <Col xs={6}>
                    <Form.Label className="small fw-semibold">Date</Form.Label>
                    <Form.Control
                      type="date"
                      value={form.paidAt}
                      onChange={(e) => setForm((p) => ({ ...p, paidAt: e.target.value }))}
                    />
                  </Col>
                </Row>

                <Form.Group className="mb-2">
                  <Form.Label className="small fw-semibold">Payment Method</Form.Label>
                  <Form.Select
                    value={form.method}
                    onChange={(e) => setForm((p) => ({ ...p, method: e.target.value }))}
                  >
                    {METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group className="mb-2">
                  <Form.Label className="small fw-semibold">Note (optional)</Form.Label>
                  <Form.Control
                    placeholder="e.g. 2025 tax prep balance"
                    value={form.note}
                    onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Send Receipt</Form.Label>
                  <Form.Select
                    value={form.sendReceipt}
                    onChange={(e) => setForm((p) => ({ ...p, sendReceipt: e.target.value }))}
                  >
                    <option value="none">Don't send</option>
                    <option value="email">Email only</option>
                    <option value="sms">Text only</option>
                    <option value="both">Email + Text</option>
                  </Form.Select>
                </Form.Group>

                <Button type="submit" variant="success" className="w-100" disabled={saving}>
                  {saving ? "Saving…" : "Record Payment"}
                </Button>
              </Form>
            </Card.Body>
          </Card>
        </Col>

        <Col md={8}>
          <Card className="crm-card border-0">
            <Card.Header className="card-header-clean d-flex justify-content-between align-items-center flex-wrap gap-2">
              <span>
                Payments <Badge bg="secondary">{filtered.length}</Badge>
                <span className="ms-2 small text-muted">
                  Total: ${totalCollected.toFixed(2)}
                </span>
              </span>
              <div className="d-flex gap-2">
                <Form.Control
                  size="sm"
                  style={{ width: 160 }}
                  placeholder="Search…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Form.Select
                  size="sm"
                  style={{ width: 150 }}
                  value={methodFilter}
                  onChange={(e) => setMethodFilter(e.target.value)}
                >
                  <option value="all">All methods</option>
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </Form.Select>
              </div>
            </Card.Header>
            <Card.Body>
              {loading ? (
                <Spinner animation="border" />
              ) : filtered.length === 0 ? (
                <p className="text-muted mb-0">No payments recorded yet.</p>
              ) : (
                <Table responsive hover size="sm" className="align-middle">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Client</th>
                      <th>Amount</th>
                      <th>Method</th>
                      <th>Receipt</th>
                      <th>Sent</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => (
                      <tr key={p._id}>
                        <td className="text-nowrap">{new Date(p.paidAt).toLocaleDateString()}</td>
                        <td>{contactName(p)}</td>
                        <td className="fw-semibold">${Number(p.amount).toFixed(2)}</td>
                        <td>{METHOD_LABELS[p.method] || p.method}</td>
                        <td className="small text-muted">{p.receiptNumber}</td>
                        <td>
                          {p.receiptEmailedAt && <Badge bg="info" className="me-1">✉</Badge>}
                          {p.receiptTextedAt && <Badge bg="success" className="me-1">💬</Badge>}
                          {!p.receiptEmailedAt && !p.receiptTextedAt && (
                            <span className="text-muted small">—</span>
                          )}
                        </td>
                        <td className="text-nowrap">
                          <Button
                            size="sm"
                            variant="outline-primary"
                            className="me-1"
                            onClick={() => handleSendReceipt(p, "email")}
                            title="Email receipt"
                          >
                            Email
                          </Button>
                          <Button
                            size="sm"
                            variant="outline-success"
                            className="me-1"
                            onClick={() => handleSendReceipt(p, "sms")}
                            title="Text receipt"
                          >
                            Text
                          </Button>
                          <Button
                            size="sm"
                            variant="outline-danger"
                            onClick={() => handleDelete(p)}
                            title="Delete"
                          >
                            <FaTrash />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </AppLayout>
  );
}

export default PaymentsPage;
