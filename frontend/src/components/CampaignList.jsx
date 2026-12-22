import { Card, Button, Badge } from "react-bootstrap";
import { FaPaperPlane, FaTrash, FaEdit } from "react-icons/fa";

const STATUS_TONE = {
    sent: "green",
    scheduled: "amber",
    sending: "blue",
    failed: "red",
    draft: "gray",
};

const TYPE_TONE = {
    sms: "teal",
    email: "blue",
    both: "purple",
};

function CampaignList({
    campaigns,
    onSendCampaign,
    onDeleteCampaign,
    onEditCampaign,
}) {
    return (
        <Card className="crm-card page-panel-campaigns-secondary border-0">
            <Card.Header className="card-header-clean d-flex justify-content-between align-items-center">
                <span>Campaigns</span>
                <Badge bg="secondary">{campaigns.length}</Badge>
            </Card.Header>

            <div className="jat-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                <div style={{ overflowX: "auto" }}>
                    <table className="jat-table">
                        <thead>
                            <tr>
                                <th>Campaign</th>
                                <th>Type</th>
                                <th>Status</th>
                                <th className="jat-num">Recipients</th>
                                <th>Scheduled</th>
                                <th>Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {campaigns.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="jat-empty">
                                        No campaigns created yet.
                                    </td>
                                </tr>
                            ) : (
                                campaigns.map((campaign) => {
                                    const status = campaign.status || "draft";
                                    const type = campaign.type || "sms";
                                    return (
                                        <tr key={campaign._id}>
                                            <td>
                                                <div className="jat-cell-main">
                                                    <strong>{campaign.name}</strong>
                                                    {campaign.subject && (
                                                        <span className="jat-sub">{campaign.subject}</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td>
                                                <span className={`jat-pill jat-pill-${TYPE_TONE[type] || "gray"}`}>
                                                    {type}
                                                </span>
                                            </td>
                                            <td>
                                                <span className={`jat-pill jat-pill-${STATUS_TONE[status] || "gray"}`}>
                                                    {status}
                                                </span>
                                            </td>
                                            <td className="jat-num">
                                                <div className="jat-cell-main">
                                                    <strong>{campaign.contactIds?.length || 0}</strong>
                                                    {campaign.sendStats && (
                                                        <span className="jat-sub">
                                                            {campaign.sendStats.sms && type !== "email" && (
                                                                <>SMS: sent {campaign.sendStats.sms.sent || 0} • delivered {campaign.sendStats.sms.delivered || 0} • failed {campaign.sendStats.sms.failed || 0} • skipped {campaign.sendStats.sms.skipped || 0}{campaign.sendStats.sms.retries ? ` • retries ${campaign.sendStats.sms.retries}` : ""}</>
                                                            )}
                                                            {campaign.sendStats.sms && campaign.sendStats.email && type === "both" && <br />}
                                                            {campaign.sendStats.email && type !== "sms" && (
                                                                <>Email: sent {campaign.sendStats.email.sent || 0} • failed {campaign.sendStats.email.failed || 0} • skipped {campaign.sendStats.email.skipped || 0}</>
                                                            )}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="jat-date">
                                                {campaign.scheduledAt
                                                    ? new Date(campaign.scheduledAt).toLocaleString()
                                                    : "—"}
                                            </td>
                                            <td className="jat-date">
                                                {campaign.createdAt
                                                    ? new Date(campaign.createdAt).toLocaleDateString()
                                                    : "—"}
                                            </td>
                                            <td>
                                                <div className="jat-actions">
                                                    <Button
                                                        size="sm"
                                                        variant="outline-primary"
                                                        onClick={() => onEditCampaign(campaign)}
                                                    >
                                                        <FaEdit className="me-1" />
                                                        Edit
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="dark"
                                                        onClick={() => onSendCampaign(campaign._id)}
                                                        disabled={status === "sent" || status === "sending"}
                                                    >
                                                        <FaPaperPlane className="me-1" />
                                                        {status === "sent"
                                                            ? "Sent"
                                                            : status === "sending"
                                                                ? "Sending…"
                                                                : "Send"}
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline-danger"
                                                        onClick={() => onDeleteCampaign(campaign._id)}
                                                    >
                                                        <FaTrash className="me-1" />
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
        </Card>
    );
}

export default CampaignList;
