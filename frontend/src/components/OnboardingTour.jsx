import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "react-bootstrap";
import { FaQuestionCircle, FaTimes } from "react-icons/fa";

const TOURS = {
  "/dashboard": [
    { selector: null, title: "Welcome to DPS CRM 👋", text: "This is your Dashboard — your daily command center. Let's take a quick tour of everything." },
    { selector: '[data-tour="dashboard-stats"]', title: "Stats Overview", text: "See counts for contacts, messages, text blasts, drip campaigns, and emails at a glance. These update in real time. Click any card to jump to that section." },
    { selector: '[data-tour="dashboard-appointments"]', title: "Today's Appointments", text: "Appointments scheduled for today appear here. Click 'View Calendar' to open the full booking calendar." },
    { selector: '[data-tour="dashboard-week"]', title: "This Week's Bookings", text: "A quick view of all bookings this week, color-coded by preparer (blue=Pierre, purple=Dalia, green=Severe, orange=Jean, pink=Ricot). Real estate shows in teal (DPS Realty)." },
    { selector: '[data-tour="dashboard-followups"]', title: "AI Follow-Up Suggestions", text: "AI analyzes your contacts and suggests follow-ups based on days since last contact, missing info, and tags. Click 'Refresh' to re-analyze. Click a suggestion to act on it." },
    { selector: '[data-tour="dashboard-insights"]', title: "📊 AI Revenue Insights", text: "AI reviews your appointments, contacts, campaigns, and emails to surface revenue trends, busy periods, top services, preparer workload balance, and outreach gaps. Each insight includes a priority (high/medium/low) and a recommended action. Click 'Refresh' to re-analyze with the latest data." },
    { selector: '[data-tour="dashboard-messages"]', title: "Front-Page Booking Messages", text: "Messages submitted from the DPS website booking form appear here. Staff can delete them (with a confirmation prompt and audit log). Use the × button or bulk-select checkboxes." },
    { selector: '[data-tour="dashboard-quick-actions"]', title: "Quick Actions", text: "Use this dropdown to quickly navigate to Contacts, Emails, Templates, Campaigns, or Booking. Keeps you one click away from any section." },
    { selector: null, title: "AI Chat (bottom-right)", text: "Click the robot button (🤖) to open the DPS CRM Assistant. Ask how to use the CRM ('How do I send a campaign?') — or general questions like tax deadlines and IRS forms; it can search the web for current answers." },
    { selector: null, title: "Support Chat (bottom-right)", text: "Click the chat bubble above the other buttons to message the developer directly. Your message is emailed to them and you can see replies right in the widget." },
    { selector: null, title: "Onboarding Tour (bottom-right)", text: "Click the ? button (here) anytime to restart this tour on any page. Each page has its own detailed tour." },
    { selector: null, title: "You're all set! 🎉", text: "Explore the sidebar for more pages. Let's move on to Contacts next." },
  ],
  "/contacts": [
    { selector: null, title: "Contacts Page", text: "Manage all your client contacts here. This is where you add, edit, search, and view client details." },
    { selector: '[data-tour="contacts-search"]', title: "AI Search", text: "Type natural language like 'contacts missing email' or 'clients tagged lead' and AI filters the list for you. Click 'Clear' to reset." },
    { selector: '[data-tour="contacts-list"]', title: "Contacts List", text: "Click a contact to view their details. Use the dropdown for quick selection with 100+ contacts. Search bar filters by name, phone, email, tags, or notes." },
    { selector: '[data-tour="contacts-summary"]', title: "Contact Details", text: "View contact info, tags, notes, birthday, and recent activity. Shows SMS/Email counts. Click 'Generate AI Summary' for a 2-3 sentence brief based on their info and message history." },
    { selector: '[data-tour="contacts-ai-summary"]', title: "AI Summary", text: "Click 'Generate AI Summary' to get a quick brief of this contact — key facts, situation, and suggested follow-up actions. Great for prep before reaching out." },
    { selector: '[data-tour="contacts-suggest-tags"]', title: "AI Suggest Tags", text: "Click 'Suggest Tags' to have AI analyze the contact's info, messages, and emails, then suggest relevant tags (e.g., '1099-filer', 'needs-follow-up'). Click a tag badge to see how to apply it." },
    { selector: '[data-tour="contacts-documents"]', title: "Client Documents", text: "If the contact is linked to a client account, their uploaded documents (PDFs, images) appear here. Click 'Connect client account' to link by email. Use 'Download' to save a document to your device. AI/OCR extraction is hidden until a real vision provider is configured." },
    { selector: '[data-tour="contacts-suggest-replies"]', title: "AI Suggest Replies & Polish", text: "In the conversation panel, click 'Suggest Replies' for 3 AI-drafted SMS replies, or '✨ Polish' to AI-rewrite your own draft for clarity and tone before sending." },
    { selector: null, title: "Quick Send — Text, Email, or Both", text: "With a contact selected, use the Send Text / Send Email / Send Both buttons under Contact Details for one-off outreach. 'Both' sends the same message as a text AND an email (with a subject) in one click." },
    { selector: null, title: "No-Visit Filter", text: "The status dropdown has a 'No visit (1yr+)' option — it lists clients with no appointment on record or whose last visit was over a year ago, with a live count badge. Great for finding win-back candidates." },
    { selector: '[data-tour="contacts-add"]', title: "Add/Edit Contact", text: "Add new contacts or edit existing ones. Fields: First name, Last name, Phone, Email, Birthday, Tags (comma-separated), Notes, Custom Fields. Click 'Update Contact' to save changes. Use '+ Add Contact' button for a dedicated page." },
    { selector: null, title: "Import CSV", text: "Click '📥 Import CSV' to bulk-import contacts from a CSV file. The CSV must include a 'phone' column. Duplicates by phone are skipped. Columns: firstName, lastName, phone, email, tags, notes, birthday — plus optional sms_consent / email_consent columns (true/yes) that record marketing consent when the source data has it." },
    { selector: null, title: "Marketing Consent & Opt-Outs", text: "Each contact shows consent status under their name (e.g., 'SMS consent', 'email opted out'). Tick the checkboxes on the left to select contacts — a bulk bar appears with SMS opt-in, Email opt-in, Opt-in both, and Revoke consent. Only use these after verifying the client actually agreed to marketing messages; contacts who texted STOP or unsubscribed are skipped automatically." },
    { selector: null, title: "Calls in Conversations", text: "Inbound calls to the Twilio number are logged automatically and appear as 'Incoming call' entries in the contact's conversation thread alongside texts." },
    { selector: null, title: "Contact Lists", text: "Group contacts into named lists using the 'All lists' dropdown. Filter contacts by list. Lists help target campaigns and drips." },
    { selector: null, title: "Custom Fields", text: "Add arbitrary key/value fields to any contact (e.g., Date of Birth, Tax Year, Referral Source). Manage them in the Add/Edit Contact form." },
    { selector: '[data-tour="contacts-ai-summary"]', title: "Save AI Summary to Notes", text: "After generating an AI summary, click 'Save to Notes' to append it to the contact's notes (prefixed 'AI Summary:'). Great for keeping a record of AI insights." },
    { selector: null, title: "Done! 🎉", text: "You can now manage contacts, send messages/emails, and track conversations." },
  ],
  "/templates": [
    { selector: null, title: "Templates Page", text: "Create reusable message and email templates for campaigns and individual outreach." },
    { selector: '[data-tour="templates-form"]', title: "Create Template", text: "Enter a name, category, and body. Use {{firstName}}, {{lastName}}, or {{fullName}} placeholders for personalization. Click 'Create Template' to save." },
    { selector: '[data-tour="templates-list"]', title: "Template List", text: "All your templates appear here. Use the action buttons (Edit, Use for Campaign, Send as SMS/Email, Booking Reminder, Delete) on each card. Templates can be used in campaigns, drips, and individual messages/emails." },
    { selector: null, title: "Done! 🎉", text: "Templates save time by letting you reuse messages. Placeholders are replaced with the contact's actual info when sending." },
  ],
  "/campaigns": [
    { selector: null, title: "Campaigns Page", text: "Create and send bulk campaigns to selected contacts via SMS, email, or both." },
    { selector: '[data-tour="campaigns-form"]', title: "Create Campaign", text: "Name your campaign, choose type (SMS/Email/Both), select a template, pick recipients, and optionally schedule for later. Click 'Create Campaign' when ready." },
    { selector: '[data-tour="campaigns-ai"]', title: "AI Generate Copy", text: "Click 'AI Generate Copy' to have AI draft a subject + body from your goal description. Choose audience and tone, then click 'Generate & Create Template'. The template auto-selects." },
    { selector: null, title: "Campaign Tips", text: "You can also type a message directly in the body field (overrides template). Use {{firstName}}/{{lastName}}/{{fullName}} placeholders. Preview shows how the message looks to a selected contact." },
    { selector: '[data-tour="campaigns-list"]', title: "Campaign List", text: "View all campaigns, their status, and per-channel delivery stats — SMS shows sent/delivered/failed/skipped/retries, Email shows sent/failed/skipped. 'Delivered' means the carrier confirmed receipt, not just that Twilio accepted the message. Delete any campaign (including sent ones). Click a campaign to edit." },
    { selector: null, title: "Consent & Compliance", text: "Campaigns only reach contacts with recorded marketing consent for that channel — everyone else is counted as 'skipped'. Contacts who texted STOP or unsubscribed from email are excluded automatically. Failed SMS sends retry up to 3 times in the background." },
    { selector: null, title: "Note", text: "Campaigns can be sent! Email campaigns send via Resend with an unsubscribe link; SMS campaigns send via Twilio when configured (otherwise they're logged only). Campaigns can be created, previewed, sent, and deleted." },
    { selector: null, title: "Done! 🎉", text: "Campaigns help you reach multiple contacts at once. Use AI to generate copy quickly." },
  ],
  "/emails": [
    { selector: null, title: "Emails Page", text: "View and send individual emails to contacts." },
    { selector: '[data-tour="emails-list"]', title: "Email History", text: "All sent emails appear here, grouped by contact. Click a contact to view their email thread." },
    { selector: '[data-tour="emails-compose"]', title: "Compose Email", text: "Select a contact, choose a template (or type your own), and send. Templates support {{firstName}}, {{lastName}}, {{fullName}} placeholders. Use the 'AI Generate Copy' on the Campaigns page for AI-drafted templates." },
    { selector: null, title: "Done! 🎉", text: "Emails are sent via Resend. Check the contact's email tab for conversation history." },
  ],
  "/booking": [
    { selector: null, title: "Booking Calendar", text: "Manage all appointments here. Switch between Day, Week, and Month views using the buttons at the top." },
    { selector: '[data-tour="booking-calendar"]', title: "Calendar", text: "Days with appointments show colored chips (time + client name). Click a day to see appointments. Each preparer has their own color: Pierre=blue, Dalia=purple, Severe=green, Jean=orange, Ricot=pink. Real estate shows in teal (DPS Realty)." },
    { selector: '[data-tour="booking-ai"]', title: "AI Schedule", text: "Click 'AI Schedule', type a request like 'Book Omar for 60-min tax prep next Tuesday afternoon', and AI fills in the form fields. If it has enough details it books automatically; otherwise fill in the rest and click Book." },
    { selector: '[data-tour="booking-form"]', title: "Book Appointment", text: "Select service, preparer, date, time, and visit format. Fill in client details (name, phone, email). Click 'Book Your Appointment' to create. Real estate services are handled by DPS Realty." },
    { selector: null, title: "Done! 🎉", text: "Appointments sync with the DPS website. Clients can manage their appointments via the emailed 'Manage My Appointment' link." },
  ],
  "/analytics": [
    { selector: null, title: "Analytics Page", text: "View booking trends, contact growth, and outreach activity. Use the date range selector to filter data." },
    { selector: '[data-tour="analytics-range"]', title: "Date Range", text: "Filter all appointment data by the last 7, 30, or 90 days. Metrics and charts update automatically." },
    { selector: '[data-tour="analytics-kpis"]', title: "Key Metrics", text: "Quick stats: Booked, Confirmed, Cancelled appointments, Contacts Added, Campaigns Sent, SMS count, Emails count, and Templates count." },
    { selector: '[data-tour="analytics-trend"]', title: "Appointments by Date", text: "Area chart showing appointment volume over time. Helps you spot busy periods and trends." },
    { selector: '[data-tour="analytics-services"]', title: "Bookings by Service", text: "Horizontal bar chart showing which services are most popular. Helps you understand demand." },
    { selector: '[data-tour="analytics-preparers"]', title: "Bookings by Preparer", text: "Shows workload distribution across preparers. Helps balance scheduling." },
    { selector: '[data-tour="analytics-activity"]', title: "SMS & Email Activity", text: "Area chart of outreach activity over time. Shows your communication volume." },
    { selector: '[data-tour="analytics-insights"]', title: "📊 AI Revenue Insights", text: "AI reviews your appointments, contacts, campaigns, and emails to surface revenue trends, busy periods, top services, preparer workload balance, and outreach gaps. Each insight includes a priority (high/medium/low) and a recommended action. Click 'Refresh' to re-analyze with the latest data." },
    { selector: null, title: "Done! 🎉", text: "Use these insights to optimize scheduling, balance workloads, and improve outreach." },
  ],
  "/staff": [
    { selector: null, title: "Staff Management", text: "Admin-only page to invite and manage staff accounts." },
    { selector: '[data-tour="staff-invite"]', title: "Invite Staff", text: "Enter first name, last name, and email. An invitation email is sent with a one-time setup link (expires in 24 hours). Staff set their own password." },
    { selector: '[data-tour="staff-list"]', title: "Staff List", text: "View all staff accounts with their role and status. Use Deactivate/Reactivate to manage access. You cannot deactivate your own account." },
    { selector: null, title: "Done! 🎉", text: "Staff log in with their email + password. Accounts must be active to access the CRM. Admins can invite new staff anytime." },
  ],
  "/messages": [
    { selector: null, title: "Messages Page", text: "All SMS conversations live here. Texts sent from the CRM go out from the DPS Twilio number, and inbound replies appear automatically." },
    { selector: '[data-tour="messages-recent"]', title: "Recent Messages", text: "The latest texts across ALL contacts — click any row to jump straight into that conversation." },
    { selector: null, title: "Send Texts + Photos (MMS)", text: "Pick a contact on the left, type a message, and hit Send. To attach a photo, click thumbnails in the 'Attach photo (MMS)' strip above the text box (up to 5 images from your Media Library). The client receives them as a picture message." },
    { selector: null, title: "✨ Polish", text: "Drafted something rough? Click '✨ Polish' and AI rewrites it for clarity and tone (kept SMS-length). Review, then send." },
    { selector: null, title: "Delivery Status & Retries", text: "Outbound texts show their status in the thread — sent means Twilio accepted it, delivered means the carrier confirmed it reached the phone. Failed sends retry automatically (up to 3 attempts). Contacts who opted out can't be texted manually either." },
    { selector: null, title: "STOP / START", text: "If a client texts STOP (or UNSUBSCRIBE/CANCEL/END/QUIT), their number is added to the SMS Suppression List in Settings and matching contacts are marked opted out — campaigns and automations skip them. START opts them back in." },
    { selector: null, title: "Auto-Replies", text: "Texts that arrive while you're out of office or after hours can get automatic replies — configure them on the Automations page." },
    { selector: null, title: "Done! 🎉", text: "Inbound and outbound texts both show here. Photos appear inline in the thread." },
  ],
  "/payments": [
    { selector: null, title: "Payments & Receipts", text: "Record client payments here — DPS accepts Venmo (@DPSTax), Cash App ($DPSTAX1811), Zelle (862-766-1725), and Apple Pay (862-766-1725)." },
    { selector: null, title: "Record a Payment", text: "Pick the contact, enter the amount and payment method, add optional notes, then choose how to deliver the receipt: Email, Text (SMS), Both, or None. The client gets a professional receipt automatically." },
    { selector: null, title: "Payment History", text: "Every recorded payment is listed below with client, amount, method, and receipt delivery status — useful for reconciliation." },
    { selector: null, title: "Done! 🎉", text: "Always send a receipt — it builds trust and gives clients a paper trail." },
  ],
  "/settings": [
    { selector: null, title: "Settings", text: "Account info, the Seasonal Backdrop picker, and the SMS Suppression List." },
    { selector: null, title: "SMS Suppression List", text: "Phone numbers that texted STOP or were manually blocked. Campaigns, drips, birthday/win-back SMS, and auto-replies all skip these numbers. Add a number manually, Remove one, or Export CSV for compliance records (includes each number's opt-out/opt-in history)." },
    { selector: null, title: "Seasonal Backdrop", text: "Pick a background for the whole app: Default, holiday photos (Christmas x2, Valentine's, Memorial Day, July 4th), color themes (Halloween, Winter, Spring, Summer, Autumn), or 'Custom photo'." },
    { selector: null, title: "Custom Photo Wallpaper", text: "To use your own image: go to Media Library, click 'Wallpaper' on any uploaded image. It becomes the app background with a readability overlay that adapts to light/dark mode. Saved on this device." },
    { selector: null, title: "Developer Support", text: "If something breaks, use 'Message developer' to open the in-app support chat (bottom-right bubble on every page), or email/text the developer directly with the buttons shown." },
    { selector: null, title: "Done! 🎉", text: "Theme toggle (sidebar) switches light/dark; backdrops work with both." },
  ],
  "/media": [
    { selector: null, title: "Media Library", text: "Your file library — images and documents you can attach to texts, use in emails, or set as the app wallpaper." },
    { selector: null, title: "Upload", text: "Click 'Upload File' (max 12MB). Photos over ~1.5MB auto-resize to 2048px so they work as MMS attachments and in emails — no manual compression needed." },
    { selector: null, title: "View / Wallpaper / Download / Delete", text: "Every file has 4 actions: View opens a full-size preview, Wallpaper sets it as the app background, Download saves the original file, Delete removes it." },
    { selector: null, title: "Use in Messages", text: "Open any contact's conversation and the 'Attach photo (MMS)' strip shows your images — click up to 5 to send them as a picture text." },
    { selector: null, title: "Done! 🎉", text: "Media files power MMS texting, email images, and custom wallpapers." },
  ],
  "/drip-campaigns": [
    { selector: null, title: "Drip Campaigns 📧", text: "Create timed email sequences (drips) that send automatically to enrolled contacts at scheduled intervals. Great for welcome series, follow-ups, and re-engagement." },
    { selector: null, title: "Step 1 — Name it", text: "Enter a clear campaign name (e.g., 'Welcome Series' or 'April 15 Reminder'). This is for your reference only." },
    {
      selector: null,
      title: "Step 2 — Add an email",
      text: "Each step is one email in your sequence. Click 'Add Step' for every email you want to send.",
      bullets: [
        "Step 1 is usually the welcome email.",
        "Later steps can be reminders or follow-ups.",
      ],
    },
    {
      selector: null,
      title: "Set the delay",
      text: "Enter the number of days to wait before this email sends:",
      bullets: [
        "0 days — send immediately when the contact enrolls.",
        "3 days — wait 3 days after the previous email sends.",
        "Later delays build on the previous step’s actual send time.",
      ],
    },
    {
      selector: null,
      title: "Write the subject and body",
      text: "The subject is the email’s title. The body is the message your client reads.",
      example: "Subject: Welcome to DPS\n\nBody: Hi {{firstName}},\nWelcome to {{companyName}}.\nCall us at {{companyPhone}} to book your visit.",
    },
    {
      selector: null,
      title: "Personalize with placeholders",
      text: "Type these placeholders anywhere in the subject or body. They are replaced automatically for each contact when the email sends:",
      bullets: [
        "{{firstName}} → contact’s first name",
        "{{lastName}} → contact’s last name",
        "{{fullName}} → contact’s first and last name",
        "{{companyName}} → DPS Professional Tax Services",
        "{{companyPhone}} → (973) 327-2340",
      ],
    },
    { selector: null, title: "Step 3 — Use a Template", text: "Each step has a 'Use a template' dropdown. Pick an existing template to auto-fill the body, then tweak as needed." },
    { selector: null, title: "Step 4 — AI Generate", text: "Use the 'AI Generate Step' panel: pick a step number, type a goal (e.g., 'welcome new clients and ask them to upload documents'), click Generate. AI fills that step's subject + body. Review and edit before saving." },
    { selector: null, title: "Step 5 — Enroll Contacts", text: "Check the contacts you want to enroll. They must have an email address. Click 'Create & Enroll' to start the drip." },
    { selector: null, title: "How it runs", text: "The scheduler checks every minute. When a step's delay has passed, it sends the email and advances to the next step. When all steps are done, the enrollment completes. Drips run in the background — you don't need to be logged in. Contacts need recorded email marketing consent to stay enrolled, and every drip email includes an unsubscribe link — if a client clicks it, future drip emails to them stop automatically." },
    { selector: null, title: "Tips", text: "Start with delay 0 for the first email (immediate welcome), then 3-7 days for follow-ups. Keep bodies under 500 chars for best deliverability. Test on yourself first." },
    { selector: null, title: "Done! 🎉", text: "Drip campaigns help you stay in touch automatically. Check the list for status and step progress." },
  ],
  "/automations": [
    {
      selector: null,
      title: "Automations overview",
      text: "Five automation cards — each saves instantly when you change a field. Out-of-office and after-hours reply to inbound texts; birthday and win-back run on the daily scheduler; the AI Receptionist toggle controls the Vapi phone line.",
      bullets: [
        "Out-of-Office uses a start and end date.",
        "After-Hours uses a daily time window (overnight OK, e.g. 5 PM → 9 AM).",
        "AI Receptionist turns the +1 (908) 487-9934 phone line on/off.",
        "Birthday Greeting uses contact birthday records.",
        "Win-Back re-engages clients who haven't booked in N days.",
      ],
    },
    {
      selector: '[data-tour="automations-out-of-office"]',
      title: "Out-of-Office Responder — LIVE",
      text: "When someone texts your Twilio number during the date range, they get your auto-reply automatically (from your Twilio number).",
      bullets: [
        "Choose the Start Date and End Date.",
        "Choose SMS, Email, or SMS + Email (SMS is what fires on inbound texts; email channel is for future use).",
        "Flip Active on to enable. Placeholders: {{firstName}}, {{fullName}}, {{companyName}}, {{companyPhone}}.",
      ],
    },
    {
      selector: '[data-tour="automations-after-hours"]',
      title: "After-Hours Responder — LIVE",
      text: "Texts arriving inside the window get an instant reply. Overnight windows like 5:00 PM → 9:00 AM work correctly.",
      bullets: [
        "Start Time = when closed replies begin; End Time = when they stop.",
        "Choose channels and write the message. Active switch enables it.",
      ],
    },
    {
      selector: '[data-tour="automations-receptionist"]',
      title: "AI Receptionist (Alex) — phone line on/off",
      text: "Controls the Vapi phone line +1 (908) 487-9934. ON = 'Alex' answers calls, takes messages, and can book real appointments on the spot. OFF = the number switches to an after-hours assistant that takes a message for follow-up.",
      bullets: [
        "Every call is logged on the Voice Messages page with transcript, summary, and the caller's message — matched to a contact by phone number.",
        "Calls that book appointments appear on the Booking calendar immediately.",
        "The switch shows the live state from Vapi — if it was changed in the Vapi dashboard, the CRM picks it up.",
      ],
    },
    {
      selector: '[data-tour="automations-birthday"]',
      title: "Birthday Greeting",
      text: "Runs daily on the scheduler. Toggle OFF = the classic default birthday email at 9 AM ET. Toggle ON = uses your chosen channels (SMS/email/both), custom messages, and send time.",
      bullets: [
        "Contact needs a birthday + phone and/or email depending on channels.",
        "Contacts need marketing consent for the chosen channel — birthday emails/texts skip anyone who hasn't opted in or who opted out.",
        "A contact isn't greeted twice on the same date.",
      ],
    },
    {
      selector: '[data-tour="automations-winback"]',
      title: "Win-Back — Inactive Clients",
      text: "Emails/texts clients whose last appointment is older than 'Inactive After' days — once per day at the send time, until they book again.",
      bullets: [
        "Set the day threshold (default 365), send time, channels, and messages.",
        "Check 'AI-personalize' and Groq writes a unique message per client using their visit history (capped at 30/day; extras get the template).",
        "Only contacts with marketing consent are contacted; opted-out clients are skipped and win-back emails include an unsubscribe link.",
        "Sent messages are logged in each contact's conversation/email thread.",
      ],
    },
    {
      selector: '[data-tour="automations-delivery-note"]',
      title: "Delivery note",
      text: "The status note at the bottom explains exactly what's live. Test with your own number before relying on automations.",
    },
    {
      selector: null,
      title: "You're ready! 🎉",
      text: "Flip the toggles on, set your windows/messages, and the CRM handles the rest.",
    },
  ],
  "/voice-messages": [
    { selector: null, title: "Voice Messages", text: "Every call to the AI receptionist line (+1 908 487-9934) lands here — who called, what they wanted, and the full transcript." },
    {
      selector: '[data-tour="voice-filters"]',
      title: "Search & filter calls",
      text: "Search across caller name, phone, message, and transcript. Filter to All calls, With messages, Priority/urgent, or Unknown callers — great for finding callers who aren't in your contacts yet.",
    },
    {
      selector: '[data-tour="voice-call-card"]',
      title: "Call details",
      text: "Each card shows the caller's phone, matched contact, call duration, outcome, priority flag, the AI-written summary, and the message they left. Expand a card to read the full transcript.",
      bullets: [
        "Unknown callers are auto-created as contacts tagged 'phone-message' (or 'urgent' for priority calls).",
        "Calls the AI booked as appointments also appear on the Booking calendar.",
        "Turn the line on/off from Automations → AI Receptionist.",
      ],
    },
    { selector: null, title: "Done! 🎉", text: "Missed calls are never lost — check this page at the start of each day." },
  ],
};

const DEFAULT_TOUR = [
  { selector: null, title: "Welcome to DPS CRM 👋", text: "Use the sidebar to navigate. The floating buttons bottom-right are: 🤖 AI assistant (CRM help + web search), 💬 developer support chat, and ? this tour." },
];

export default function OnboardingTour() {
  const location = useLocation();
  const steps = TOURS[location.pathname] || DEFAULT_TOUR;

  const [step, setStep] = useState(-1);
  const [targetRect, setTargetRect] = useState(null);

  const started = step >= 0 && step < steps.length;
  const current = started ? steps[step] : null;

  useEffect(() => {
    if (!started || !current?.selector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector(current.selector);
    if (el) {
      const rect = el.getBoundingClientRect();
      setTargetRect({
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        height: rect.height,
      });
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setTargetRect(null);
    }
  }, [step, started, current]);

  // Reset step when route changes
  useEffect(() => {
    setStep(-1);
  }, [location.pathname]);

  function next() {
    if (step < steps.length - 1) setStep(step + 1);
    else setStep(-1);
  }

  function back() {
    if (step > 0) setStep(step - 1);
  }

  function skip() {
    setStep(-1);
  }

  if (step === -1) {
    return (
      <button
        type="button"
        className="tour-help-btn"
        onClick={() => setStep(0)}
        aria-label="Start onboarding tour"
        title="Take a quick tour of this page"
      >
        <FaQuestionCircle />
      </button>
    );
  }

  return (
    <>
      <div className="tour-overlay" onClick={skip} />

      {targetRect && (
        <div
          className="tour-spotlight"
          style={{
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
        />
      )}

      <div className="tour-card">
        <button type="button" className="tour-card-close" onClick={skip} aria-label="Close tour">
          <FaTimes />
        </button>
        <h3 className="tour-card-title">{current.title}</h3>
        <p className="tour-card-text">{current.text}</p>
        {Array.isArray(current.bullets) && (
          <ul className="tour-card-list">
            {current.bullets.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        )}
        {current.example && (
          <div className="tour-card-example">
            <strong>Example</strong>
            <div>{current.example}</div>
          </div>
        )}
        <div className="tour-card-actions">
          {step > 0 && (
            <Button size="sm" variant="outline-secondary" onClick={back}>
              Back
            </Button>
          )}
          <span className="tour-card-progress">
            {step + 1} / {steps.length}
          </span>
          <Button size="sm" variant="primary" onClick={next}>
            {step === steps.length - 1 ? "Finish" : "Next"}
          </Button>
        </div>
      </div>
    </>
  );
}