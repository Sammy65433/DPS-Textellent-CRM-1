import { useState } from "react";
import { Card, Form, Button } from "react-bootstrap";
import { FaSearch, FaTimes, FaChevronDown, FaChevronUp } from "react-icons/fa";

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
}) {
    const [open, setOpen] = useState(true);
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

                {open && (
                <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                    <div style={{ overflowX: "auto" }}>
                        <table className="jat-table">
                            <thead>
                                <tr>
                                    <th style={{ width: 32 }}></th>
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
                                                    <Form.Check type="checkbox" />
                                                </td>
                                                <td>
                                                    <div className="jat-cell-main">
                                                        <strong>{name || "Unnamed contact"}</strong>
                                                        <span className="jat-sub">{contact.email || "No email"}</span>
                                                        {consentSummary(contact) && (
                                                            <span className="jat-sub">{consentSummary(contact)}</span>
                                                        )}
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
