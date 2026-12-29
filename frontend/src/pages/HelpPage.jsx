import { useMemo, useState } from "react";
import { Alert, Button, Card, Col, Form, Row, Spinner } from "react-bootstrap";
import {
    FaColumns,
    FaUsers,
    FaFileAlt,
    FaBullhorn,
    FaEnvelope,
    FaImage,
    FaPaperPlane,
    FaChartBar,
    FaCalendarCheck,
    FaUserShield,
    FaRobot,
    FaQuestionCircle,
    FaSearch,
    FaReceipt,
    FaShieldAlt,
    FaPhoneVolume,
    FaMapSigns,
    FaComments,
    FaCogs,
    FaPhone,
    FaSms,
    FaGoogle,
} from "react-icons/fa";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import MarkdownText from "../components/MarkdownText";
import { sendAIChat } from "../api/api";

const SECTIONS = [
    { icon: FaColumns, title: "Dashboard", color: "#0f5c54", items: ["Overview of contacts, templates, campaigns, emails, and appointments.", "Today's appointments and this week's bookings at a glance.", "Quick Actions dropdown for one-click navigation.", "AI Follow-Up Suggestions and AI Revenue Insights.", "Front-page booking messages from the DPS website."] },
    { icon: FaUsers, title: "Contacts", color: "#6e42a8", items: ["Add, edit, delete contacts (or use the dedicated Add Contact page).", "Search by name, phone, email, tags, or notes; AI Search understands plain English.", "Filter by status (Active/Inactive/Recent), 'No visit (1yr+)' for clients with no appointment in over a year, tags, and contact lists.", "Import contacts from CSV (phone column required).", "Custom fields (e.g., Date of Birth) on each contact.", "AI Summary (save to notes), Suggest Tags, Suggest Replies.", "Quick Send buttons: Send Text, Send Email, or Send Both — one-off outreach without leaving the page.", "Send SMS with photo attachments, book appointments, send account-link invitations.", "View conversation history (including inbound calls), documents, and visit stats.", "Marketing consent: each contact shows SMS/email consent or opt-out status; tick row checkboxes for bulk opt-in/revoke with staff attestation — opted-out contacts are never re-consented this way.", "CSV import accepts optional sms_consent / email_consent columns."] },
    { icon: FaEnvelope, title: "Messages", color: "#0f766e", items: ["Two-way SMS with clients via the DPS Twilio number — inbound replies appear automatically.", "Recent Messages card shows the latest texts across all contacts; click to jump into a thread.", "Attach up to 5 photos per message (MMS) from the Media Library — images show inline in the thread.", "✨ Polish button AI-rewrites your draft for clarity and tone before sending.", "✨ Suggest Replies drafts 3 AI response options based on the conversation.", "Out-of-office and after-hours auto-replies fire on inbound texts (configure in Automations).", "Outbound texts show delivery status — sent means Twilio accepted it, delivered means the carrier confirmed receipt; failed sends retry automatically (up to 3 attempts).", "Inbound calls to the Twilio number appear as 'Incoming call' entries in the contact's thread.", "STOP/START keywords manage SMS opt-outs automatically."] },
    { icon: FaReceipt, title: "Payments", color: "#b45309", items: ["Record client payments: Venmo @DPSTax, Cash App $DPSTAX1811, Zelle 862-766-1725, Apple Pay 862-766-1725, or Other.", "Choose receipt delivery per payment: Email, Text (SMS), Both, or None — the client gets a professional receipt automatically.", "Payment history lists every payment with amount, method, and receipt status for reconciliation."] },
    { icon: FaFileAlt, title: "Templates", color: "#f59e0b", items: ["Create/edit/delete templates with placeholders ({{firstName}}, {{lastName}}, {{fullName}}, {{companyName}}, {{companyPhone}}, {{companyEmail}}, {{companyAddress}}, {{companyWebsite}}).", "AI Generate Template from a goal description.", "Company info (DPS) reference panel.", "Action buttons: Use for Campaign, Send as SMS, Send as Email, Booking Reminder, Edit, Delete."] },
    { icon: FaBullhorn, title: "Text Blasts (Campaigns)", color: "#dc2626", items: ["Create bulk SMS/email campaigns to selected contacts.", "Choose a template or type a message directly (overrides template).", "AI Generate Copy from a goal + audience + tone.", "Schedule campaigns; edit name/type/status/subject/body/template.", "Search and filter; Recurring Campaigns + View Templates links.", "Consent enforcement: campaigns only reach contacts with recorded marketing consent — others are counted as 'skipped'.", "After sending, the list shows per-channel stats: SMS sent/delivered/failed/skipped/retries and Email sent/failed/skipped."] },
    { icon: FaEnvelope, title: "Emails", color: "#2563eb", items: ["View and send individual emails to contacts.", "Recent Emails card shows the latest emails across all contacts; click to open that contact's thread.", "Choose a template or type your own body.", "✨ Polish button AI-rewrites subject + body for clarity and tone.", "AI Generate Email (subject + body from a goal).", "AI Suggest Replies based on email history.", "AI Summary of the contact's email thread (save to notes).", "Delete individual emails or entire conversations."] },
    { icon: FaImage, title: "Media Library", color: "#0891b2", items: ["Upload images/PDFs (max 12MB). Photos over ~1.5MB auto-resize to 2048px so they work as MMS attachments.", "Grid view with previews; click any file to View it full-size.", "Per-file actions: View, Wallpaper (sets it as the app background), Download (saves the original), Delete.", "Attach images to text messages (up to 5 per MMS) and reference files in emails/campaigns.", "Search by name/filename."] },
    { icon: FaPaperPlane, title: "Drip Campaigns", color: "#7c3aed", items: ["Multi-step timed email sequences.", "Each step: delay (days), subject, body. Placeholders supported.", "Click a campaign to view its steps, Edit it, or Pause/Resume — pausing holds pending sends instead of cancelling them.", "AI Generate per step + template selector.", "Load Sample Drip (3-step welcome series).", "Enroll contacts; scheduler runs every minute in the background.", "Contacts need recorded email marketing consent to stay enrolled; every drip email includes an unsubscribe link that stops future emails automatically."] },
    { icon: FaCalendarCheck, title: "Booking", color: "#16a34a", items: ["Full calendar (Day/Week/Month views).", "Create, edit, cancel appointments (tax + realty).", "AI Schedule: type a request, AI fills the form and can auto-book.", "Find existing contact + auto-fill client details.", "Mark Time Unavailable (bottom of the booking panel): office use only — marks a preparer's slot as unavailable (lunch, meetings) so clients can't book it. Not for cancelling appointments.", "15-min slots, dynamic office hours, notes with suggested chips."] },
    { icon: FaChartBar, title: "Analytics (Reports)", color: "#ea580c", items: ["Tabs: Dashboard, Messages, Text Blast, Automations, Auto Responders.", "KPIs: Booked, Confirmed, Cancelled, Contacts, Campaigns, SMS, Emails, Templates.", "Charts: appointments by date, by service, by preparer, SMS/email activity.", "Date range filter (7/30/90 days).", "AI Revenue Insights with priority + recommendations."] },
    { icon: FaPhoneVolume, title: "Voice Messages", color: "#0369a1", items: ["Every call to the AI receptionist line (+1 908 487-9934) is logged here — caller phone, matched contact, duration, outcome, priority flag, AI summary, taken message, and full transcript.", "Search across name/phone/message/transcript; filter by All calls, With messages, Priority/urgent, or Unknown callers.", "Unknown callers are auto-created as contacts tagged 'phone-message' (or 'urgent' for priority calls); the message is also appended to the contact's notes.", "The AI receptionist (Alex) can book real appointments mid-call — those appear on the Booking calendar immediately.", "Turn the phone line on/off from Automations → AI Receptionist."] },
    { icon: FaCogs, title: "Automations", color: "#db2777", items: ["Out-of-Office (LIVE): inbound texts during the date range get your auto-reply from the Twilio number.", "AI Receptionist: on/off switch for the Vapi phone line +1 (908)487-9934 — ON = Alex answers and books appointments, OFF = after-hours assistant takes a message. Shows live state from Vapi.", "After-Hours (LIVE): inbound texts inside the time window get an instant reply; overnight windows (e.g. 5 PM → 9 AM) work.", "Birthday Greeting: daily scheduler. Toggle off = default email at 9 AM ET; on = your channels, messages, and send time (SMS/email/both).", "Win-Back: emails/texts clients with no appointment in N days (default 365), once daily at the send time. 'AI-personalize' lets Groq write a unique message per client (capped 30/day).", "Channels: SMS only, Email only, or SMS + Email. Placeholders: {{firstName}}, {{fullName}}, {{companyName}}, {{companyPhone}}. SMS requires the Twilio number and is off in mock mode.", "Birthday and Win-Back only contact clients with recorded marketing consent for the chosen channel — opted-out clients are skipped, and marketing emails include an unsubscribe link."] },
    { icon: FaUserShield, title: "Staff Management (Admin)", color: "#0f5c54", items: ["Invite staff (email + one-time setup link, 24h expiry).", "Deactivate/reactivate accounts. Cannot deactivate yourself.", "Role-based: admin vs. staff."] },
    { icon: FaQuestionCircle, title: "Settings", color: "#475569", items: ["Seasonal Backdrop picker: Default, holiday photos (Christmas x2, Valentine's, Memorial Day, July 4th), color themes (Halloween, Winter, Spring, Summer, Autumn), or Custom photo.", "Custom photo: click 'Wallpaper' on any image in Media Library — becomes the app background with a light/dark-aware overlay.", "Saved per device in the browser; theme toggle in the sidebar switches light/dark.", "SMS Suppression List: phone numbers that texted STOP or were manually blocked — campaigns, drips, birthday/win-back, and auto-replies skip them. Add/remove numbers and Export CSV for the opt-out/opt-in audit trail.", "Developer Support card: 'Message developer' opens the in-app support chat, plus one-tap email and text links to the developer."] },
    { icon: FaShieldAlt, title: "Compliance & Messaging", color: "#b91c1c", items: ["Marketing consent: campaigns, drips, birthday, and win-back only send to contacts with recorded consent per channel; transactional messages (manual texts, booking confirmations, receipts) only respect opt-outs.", "SMS opt-outs: STOP/UNSUBSCRIBE/CANCEL/END/QUIT texts add the number to the SMS Suppression List and mark matching contacts opted out; START opts back in. Twilio error 21610 is handled the same way.", "Email opt-outs: every marketing email has an unsubscribe footer + one-click List-Unsubscribe header; unsubscribing sets the contact's email opt-out but keeps confirmations and receipts flowing.", "Delivery tracking: each outbound SMS stores its Twilio SID and status; a signed status callback records sent/delivered/failed per recipient and rolls up into campaign stats.", "Retries: failed SMS sends retry at 60s/5m/15m (max 3 attempts) after re-checking consent; permanent errors (bad number, unsubscribed) don't retry.", "Calls: inbound calls are logged to a CallLog matched by phone — legacy Twilio calls appear in the contact's conversation; calls to the AI receptionist line (+1 908 487-9934) get transcripts, summaries, and taken messages on the Voice Messages page."] },
    { icon: FaRobot, title: "DPS AI Assistant (🤖)", color: "#6d28d9", items: ["Floating robot button, bottom-right of every page — above the tour and support buttons.", "Ask how to use the CRM ('How do I send a campaign?', 'Where do I invite staff?') — it knows every page, button, and feature.", "Also answers general questions — tax deadlines, IRS forms, business topics — using live web search for current information; time-sensitive answers are flagged to verify with a professional.", "It sees which page you're on and which contact is selected, so answers are contextual. Powered by Gemini with Groq as backup."] },
    { icon: FaMapSigns, title: "Quick Tour (?)", color: "#0e7490", items: ["Floating ? button, bottom-right of every page — starts a step-by-step guided tour of whatever page you're viewing.", "Tours highlight the actual buttons and fields on screen and explain what each one does.", "Click it anytime to restart the tour; use Back/Next or close it early — it never gets in the way.", "New pages (like Voice Messages) get their own tour automatically."] },
    { icon: FaPhone, title: "Vapi — AI Phone Receptionist", color: "#7c3aed", items: ["Vapi is the third-party voice-AI platform that powers the receptionist — you don't need a Vapi account to use the CRM, but here's what it's doing behind the scenes.", "When someone calls +1 (908) 487-9934, Vapi's assistant 'Alex' answers: greets the caller, answers basic questions, takes messages, and can book real appointments on the DPS calendar mid-call.", "Booking works through two CRM endpoints: the assistant asks Vapi to check open slots across all five preparers, collects the caller's details, reads them back for confirmation, then books through the official DPS booking API — the client gets the usual confirmation email.", "After the call ends, Vapi sends a report to the CRM webhook: transcript, AI summary, the message left, and priority flags. That becomes a Voice Messages entry and a note on the caller's contact record.", "Staff controls: Automations → AI Receptionist toggles the line between the full booking assistant and an after-hours message-taker. Everything else (voice, prompt, tools) lives in the Vapi dashboard — contact the developer for changes."] },
    { icon: FaSms, title: "Twilio — Texting & Phone Line", color: "#c2410c", items: ["Twilio is the telecom provider behind the CRM's texting — you don't need a Twilio account to use the CRM, but here's what it's doing.", "The Twilio number handles SMS: outbound texts (campaigns, drips, manual messages, auto-replies, receipts) send through it, and inbound replies land in the contact's conversation automatically.", "It also powers compliance: STOP/START keywords update the SMS Suppression List, delivery receipts (sent → delivered/failed) come back via status callbacks, and failed sends retry automatically.", "Calls to Twilio numbers are logged to contacts — the office number forwards after a greeting, while the AI receptionist line (+1 908 487-9934) is answered by Vapi instead (Twilio only owns the phone line; Vapi handles the AI).", "MMS photo texts and appointment/receipt notifications all ride the same Twilio connection. Delivery issues or number changes → contact the developer."] },
    { icon: FaGoogle, title: "Gemini — AI Text & Answers", color: "#0d9488", items: ["Gemini (Google's AI) powers every AI feature in the CRM — you don't need a Gemini account, but here's what it's doing.", "The 🤖 assistant uses Gemini with live web search, so it can answer CRM questions AND general questions (tax deadlines, IRS forms, business topics) with current information.", "Gemini also writes: AI summaries of contacts, suggested replies, smart follow-ups, tag suggestions, meeting prep briefs, revenue insights, campaign/drip copy, and polished message rewrites.", "If Gemini is ever unavailable, the CRM automatically falls back to Groq so AI features keep working — staff never see an outage.", "Responses are cached briefly for speed; identical repeated questions answer instantly."] },
    { icon: FaComments, title: "Developer Support Chat (💬)", color: "#1d4ed8", items: ["Floating chat bubble, bottom-right of every page, above the ? button — message the developer directly inside the CRM.", "Every message is saved to the thread AND emailed to the developer, so nothing gets lost.", "Replies from the developer appear in the same widget — it polls every 15 seconds while open.", "The Settings page has a 'Message developer' button that opens the same chat, plus email and text links as backup."] },
];

function HelpPage({ theme, onToggleTheme }) {
    const [query, setQuery] = useState("");
    const [answer, setAnswer] = useState("");
    const [loading, setLoading] = useState(false);

    const normalizedQuery = query.trim().toLowerCase();

    const filteredSections = useMemo(() => {
        if (!normalizedQuery) return SECTIONS;
        return SECTIONS.filter((section) => {
            if (section.title.toLowerCase().includes(normalizedQuery)) return true;
            return section.items.some((item) =>
                item.toLowerCase().includes(normalizedQuery)
            );
        });
    }, [normalizedQuery]);

    async function ask() {
        if (!query.trim()) return;
        setLoading(true);
        setAnswer("");
        try {
            const data = await sendAIChat({
                message: query.trim(),
                context: { page: "/help", selectedContact: null, role: "staff" },
            });
            setAnswer(data.reply || "No answer available.");
        } catch (error) {
            setAnswer(error.message || "Could not get a response. Please try again.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader title="Help & Knowledge Base" subtitle="Search the guides below, or ask the AI assistant anything." />

            {/* AI Help Search */}
            <Card className="crm-card border-0 mb-4" style={{ background: "linear-gradient(135deg, #0f5c54 0%, #6e42a8 100%)", color: "#fff" }}>
                <Card.Body>
                    <div className="d-flex align-items-center gap-2 mb-2">
                        <FaRobot style={{ fontSize: "1.5rem" }} />
                        <h5 className="mb-0 fw-bold">Help Search &amp; AI Assistant</h5>
                    </div>
                    <p className="small mb-3" style={{ opacity: 0.9 }}>
                        Start typing to filter the knowledge base instantly. Press Enter or the search button to ask the AI assistant for a detailed answer.
                    </p>
                    <div className="d-flex gap-2">
                        <Form.Control
                            placeholder="Search guides or ask a question (e.g., booking, documents, staff)..."
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") ask(); }}
                            style={{ borderRadius: 999 }}
                            aria-label="Search the knowledge base or ask the AI assistant"
                        />
                        <Button variant="light" onClick={ask} disabled={loading || !query.trim()} style={{ borderRadius: 999, fontWeight: 700 }} aria-label="Ask the AI assistant">
                            {loading ? <Spinner animation="border" size="sm" /> : <FaSearch />}
                        </Button>
                    </div>

                    {normalizedQuery && (
                        <div className="d-flex align-items-center justify-content-between gap-2 mt-2 small" style={{ opacity: 0.95 }}>
                            <span>
                                {filteredSections.length === 0
                                    ? `No knowledge-base articles matched “${query.trim()}”.`
                                    : `${filteredSections.length} knowledge-base ${filteredSections.length === 1 ? "article" : "articles"} matched “${query.trim()}”.`}
                            </span>
                            <Button
                                variant="link"
                                size="sm"
                                className="text-white p-0"
                                style={{ textDecoration: "underline" }}
                                onClick={() => { setQuery(""); setAnswer(""); }}
                            >
                                Clear
                            </Button>
                        </div>
                    )}

                    {answer && (
                        <div className="mt-3 p-3 rounded" style={{ background: "rgba(255,255,255,0.15)", lineHeight: 1.6 }}>
                            <div className="small fw-bold mb-2" style={{ opacity: 0.9 }}>
                                <FaRobot className="me-1" aria-hidden="true" />
                                AI Assistant answer
                            </div>
                            <MarkdownText text={answer} />
                        </div>
                    )}
                </Card.Body>
            </Card>

            {filteredSections.length === 0 ? (
                <Alert variant="info" className="mb-4">
                    Nothing in the knowledge base matched <strong>{query.trim()}</strong>. Press Enter above to ask the AI assistant, or contact DPS at <strong>(973) 327-2340</strong>.
                </Alert>
            ) : (
                <Row className="g-3">
                    {filteredSections.map((section) => {
                        const Icon = section.icon;
                        return (
                            <Col md={6} lg={4} key={section.title}>
                                <Card className="crm-card border-0 h-100">
                                    <Card.Header
                                        className="card-header-clean d-flex align-items-center gap-2"
                                        style={{ borderLeft: `4px solid ${section.color}` }}
                                    >
                                        <Icon style={{ color: section.color }} />
                                        <span className="fw-bold">{section.title}</span>
                                    </Card.Header>
                                    <Card.Body>
                                        <ul className="mb-0 ps-3">
                                            {section.items.map((item, i) => (
                                                <li key={i} className="small mb-1" style={{ lineHeight: 1.5 }}>
                                                    {item}
                                                </li>
                                            ))}
                                        </ul>
                                    </Card.Body>
                                </Card>
                            </Col>
                        );
                    })}
                </Row>
            )}

            <div className="crm-card border-0 p-4 mt-4 text-center">
                <h5 className="mb-2">Need more help?</h5>
                <p className="text-muted mb-0">
                    Contact DPS at <strong>(973) 327-2340</strong> or{" "}
                    <a href="mailto:info@DPStaxpro.com">info@DPStaxpro.com</a>.
                </p>
            </div>
        </AppLayout>
    );
}

export default HelpPage;
