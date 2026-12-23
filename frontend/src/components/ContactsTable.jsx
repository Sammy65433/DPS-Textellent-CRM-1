import { useState } from "react";
import { Card, Form, Button } from "react-bootstrap";
import { FaSearch, FaTimes, FaChevronDown, FaChevronUp } from "react-icons/fa";
import { bulkUpdateContactConsent } from "../api/api";

function contactStatus(contact) {
    const created = contact.createdAt ? new Date(contact.createdAt) : null;
    if (!created) return { label: "No date", tone: "gray" };
    const ageDays = (Date.now() - created.getTime()) / (24 * 60 * 60 * 1000);
    if (ageDays <= 30) return { label: "Recent", tone: "green" };
    if (ageDays <= 90) return { label: "Active", tone: "teal" };
    return { label: "Inactive", tone: "gray" };
}

function consentSummary(contact) {
    const items = [];
    if (contact.smsOptedOutAt) items.push("SMS opted out");
    else if (contact.smsMarketingConsent) items.push("SMS consent");
    if (contact.emailOptedOutAt) items.push("email opted out");
    else if (contact.emailMarketingConsent) items.push("email consent");
    return items.join(" • ");
}

function ContactsTable({
    contacts,
    selectedContact,
    onSelectContact,
    onEditContact,
    onDeleteContact,
    searchTerm,
    setSearchTerm,
    onRefresh,
}) {
    const [open, setOpen] = useState(true);
    const [selectedIds, setSelectedIds] = useState(() => new Set());
    const [consentBusy, setConsentBusy] = useState(false);

    const allSelected = contacts.length > 0 && contacts.every((c) => selectedIds.has(String(c._id)));

    function toggleAll() {
        setSelectedIds((prev) => {
            if (contacts.length > 0 && contacts.every((c) => prev.has(String(c._id)))) {
                return new Set();
            }
            return new Set(contacts.map((c) => String(c._id)));
        });
    }

    function toggleOne(id) {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            const key = String(id);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }

    async function applyConsent(channel, granted) {
        const count = selectedIds.size;
        if (!count || consentBusy) return;
        const channelLabel = channel === "both" ? "SMS and email" : channel.toUpperCase();
        const action = granted ? "record consent for" : "revoke consent for";
        const confirmed = window.confirm(
            `Attest that you have verified consent and ${action} ${channelLabel} marketing messages for ${count} selected contact(s)?\n\nContacts who opted out (STOP / unsubscribe) will be skipped automatically.`
        );
        if (!confirmed) return;

        setConsentBusy(true);
        try {
            const result = await bulkUpdateContactConsent({
                contactIds: [...selectedIds],
                channel,
                granted,
                source: "staff_attestation",
            });
            alert(
                `${granted ? "Consent recorded" : "Consent revoked"} for ${result.updated} contact(s)` +
                    (result.skipped ? ` (${result.skipped} skipped — opted out or unchanged).` : ".")
            );
            setSelectedIds(new Set());
            onRefresh?.();
        } catch (error) {
            alert(error.message || "Could not update consent.");
        } finally {
            setConsentBusy(false);
        }
    }
    return (
        <Card className="crm-card border-0">
            <Card.Body className="p-0">
                <div
                    className="d-flex align-items-center justify-content-between flex-wrap gap-2 px-3 py-2"
                    style={{ borderBottom: "1px solid var(--border-light)", cursor: "pointer", userSelect: "none" }}
                    onClick={() => setOpen((v) => !v)}
                >
                    <div className="d-flex align-items-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                        <div className="search-wrapper d-flex align-items-center">
                            <FaSearch className="me-2 text-muted" />
                            <Form.Control
                                size="sm"
                                placeholder="Search contacts"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                style={{ maxWidth: 260 }}
                            />
                            {searchTerm && (
                                <Button size="sm" variant="outline-secondary" onClick={() => setSearchTerm("")} className="ms-1">
                                    <FaTimes />
                                </Button>
                            )}
                        </div>
                    </div>
                    <span className="d-flex align-items-center gap-2" style={{ color: "var(--text-soft)", fontSize: "0.85rem" }}>
                        {contacts.length} contact{contacts.length === 1 ? "" : "s"}
                        {open ? <FaChevronUp /> : <FaChevronDown />}
                    </span>
                </div>

                {selectedIds.size > 0 && (
                    <div className="d-flex align-items-center gap-2 flex-wrap px-3 py-2"
                        style={{ borderBottom: "1px solid var(--border-light)", background: "var(--bg-soft, #f8fafc)" }}>
                        <strong className="small">{selectedIds.size} selected</strong>
                        <Button size="sm" variant="outline-success" disabled={consentBusy} onClick={() => applyConsent("sms", true)}>
                            SMS opt-in
                        </Button>
                        <Button size="sm" variant="outline-success" disabled={consentBusy} onClick={() => applyConsent("email", true)}>
                            Email opt-in
                        </Button>
                        <Button size="sm" variant="outline-success" disabled={consentBusy} onClick={() => applyConsent("both", true)}>
                            Opt-in both
                        </Button>
                        <Button size="sm" variant="outline-warning" disabled={consentBusy} onClick={() => applyConsent("both", false)}>
                            Revoke consent
                        </Button>
                        <Button size="sm" variant="link" onClick={() => setSelectedIds(new Set())}>
                            Clear
                        </Button>
                    </div>
                )}

                {open && (
                <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                    <div style={{ overflowX: "auto" }}>
                        <table className="jat-table">
                            <thead>
                                <tr>
                                    <th style={{ width: 32 }}>
                                        <Form.Check
                                            type="checkbox"
                                            checked={allSelected}
                                            onChange={toggleAll}
                                            aria-label="Select all contacts"
                                        />
                                    </th>
                                    <th>Contact</th>
                                    <th>Phone</th>
                                    <th>Tags</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {contacts.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="jat-empty">
                                            No contacts found
                                        </td>
                                    </tr>
                                ) : (
                                    contacts.map((contact) => {
                                        const status = contactStatus(contact);
                                        const name = `${contact.firstName || ""} ${contact.lastName || ""}`.trim();
                                        return (
                                            <tr
                                                key={contact._id}
                                                className={`jat-row-click${selectedContact?._id === contact._id ? " jat-row-selected" : ""}`}
                                                onClick={() => onSelectContact(contact)}
                                            >
                                                <td onClick={(e) => e.stopPropagation()}>
                                                    <Form.Check
                                                        type="checkbox"
                                                        checked={selectedIds.has(String(contact._id))}
                                                        onChange={() => toggleOne(contact._id)}
                                                        aria-label={`Select ${name || "contact"}`}
                                                    />
                                                </td>
                                                <td>
                                                    <div className="jat-cell-main">
                                                        <strong>{name || "Unnamed contact"}</strong>
                                                        <span className="jat-sub">{contact.email || "No email"}</span>
                                                        {consentSummary(contact) && (
                                                            <span className="jat-sub">{consentSummary(contact)}</span>
                                                        )}
                                                        {(() => {
                                                            const openNeeds = (contact.clientNeeds || []).filter((n) => !n.done).length;
                                                            return openNeeds > 0 ? (
                                                                <span className="jat-sub" style={{ color: "#b45309" }}>
                                                                    {openNeeds} open need{openNeeds === 1 ? "" : "s"}
                                                                </span>
                                                            ) : null;
                                                        })()}
                                                    </div>
                                                </td>
                                                <td>{contact.phone || "—"}</td>
                                                <td>
                                                    {(contact.tags || "")
                                                        .split(",")
                                                        .map((t) => t.trim())
                                                        .filter(Boolean)
                                                        .slice(0, 3)
                                                        .map((t) => (
                                                            <span key={t} className="jat-tag">{t}</span>
                                                        ))}
                                                    {(contact.tags || "").split(",").filter((t) => t.trim()).length > 3 && (
                                                        <span className="jat-sub" style={{ display: "inline", marginLeft: 4 }}>
                                                            +{(contact.tags || "").split(",").filter((t) => t.trim()).length - 3}
                                                        </span>
                                                    )}
                                                </td>
                                                <td>
                                                    <span className={`jat-pill jat-pill-${status.tone}`}>{status.label}</span>
                                                </td>
                                                <td className="jat-date">
                                                    {contact.createdAt ? new Date(contact.createdAt).toLocaleDateString() : "—"}
                                                </td>
                                                <td onClick={(e) => e.stopPropagation()}>
                                                    <div className="jat-actions">
                                                        <Button size="sm" variant="outline-primary" onClick={() => onEditContact(contact)}>
                                                            Edit
                                                        </Button>
                                                        <Button size="sm" variant="outline-danger" onClick={() => onDeleteContact(contact._id)}>
                                                            Delete
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
                )}
            </Card.Body>
        </Card>
    );
}

export default ContactsTable;
