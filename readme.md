# DPS Textellent CRM

A staff-facing CRM and outreach platform for DPS Professional Tax Services. Manages contacts, SMS/email conversations, templates, campaigns, analytics, appointments, and more.

**Live:** https://www.dps-crm.com

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, React Bootstrap, React Icons, Recharts, CSS |
| Backend | Node.js, Express, MongoDB (Mongoose), JWT |
| Email | Resend |
| AI | Groq (LLM) |
| Hosting | Render |

## Applications & URLs

- Public DPS website: https://www.dpstaxpro.com
- DPS booking API: https://dps-final-tax-website.onrender.com
- CRM frontend: https://www.dps-crm.com
- CRM backend: https://dps-crm-1.onrender.com

## Features

### Dashboard
- Contact, message, template, campaign, and email counts
- Recent Messages and Recent Emails show the five newest real MongoDB records with bodies/subjects, recipients, and local timestamps
- Both recent-activity cards have Refresh and View all controls; refreshes bypass browser caching, and deleted rows are removed from selection state
- Today's appointments and this week's bookings
- New client signups alert (last 7 days)
- AI Follow-Up Suggestions (AI analyzes contacts, suggests actions)
- AI Revenue Insights (trends, busy periods, top services, recommendations)
- Front-page booking messages (with delete + bulk select)
- Quick Actions dropdown

### Contacts
- Add/edit/delete contacts; dedicated Add Contact page
- Textellent-style table view (columns, search, filter, bulk select)
- Filter by status (Active/Inactive/Recent), tags, and contact lists
- Import contacts from CSV (phone column required)
- Custom fields (key/value pairs)
- Contact lists (group contacts, filter by list)
- AI Search (natural language), AI Summary (save to notes), Suggest Tags
- Send SMS/Email, book appointments, send account-link invitations
- Conversation history, documents, AI smart replies
- Contact SMS/email histories load independently so a failed history request cannot block Contact Details or Documents
- Contact Details and Documents are always visible after selection rather than hidden inside accordions
- Contact summary state resets correctly when switching contacts; save-summary uses the supplied handler
- Save to Notes works as a true partial update: the server merges the new notes with the stored contact instead of blanking name/phone, and the updated notes appear immediately
- Documents use the linked DPS client account; duplicate contacts with the same exact email can securely reuse the existing linked account instead of returning a misleading 409
- Truly unlinked contacts show a clear explanation and Connect client account action; linked contacts show document counts and connected status
- Document downloads remain available; the nonfunctional AI/OCR button and modal were removed until a real vision/OCR provider is configured
- Notes with suggested note chips

### Templates
- Create/edit/delete templates with placeholders ({{firstName}}, {{lastName}}, {{fullName}}, {{companyName}}, {{companyPhone}}, {{companyEmail}}, {{companyAddress}}, {{companyWebsite}})
- AI Generate Template from a goal
- Company info (DPS) reference panel
- Action buttons: Use for Campaign, Send as SMS, Send as Email, Booking Reminder, Edit, Delete

### Text Blasts (Campaigns)
- Create SMS/email/both campaigns to selected contacts
- AI Generate Copy from a goal + audience + tone
- Edit campaign (name, type, status, subject, template, body, scheduled time)
- Schedule campaigns; delete campaigns
- Search and filter (All/Active/Inactive/Recent)
- Recurring Campaigns + View Templates links

### Emails
- View and send individual emails to contacts
- Email history matches both the contact ObjectId and exact recipient email, so duplicate-contact and older unlinked-email records appear correctly; Delete All uses the same scope
- Contact Details and Documents render immediately when a contact is selected (no accordion expansion required), and React hooks/state remain stable when selecting or clearing contacts
- AI Generate Email (subject + body from goal)
- AI Suggest Replies based on email history
- AI Summary of contact's email thread (save to notes)
- Templates support; delete emails/conversations

### Media Library
- Upload images/PDFs (max 5MB)
- Grid view with image previews
- Search by name/filename
- Delete files; reference by URL

### Drip Campaigns
- Multi-step timed email sequences
- Each step: delay (days), subject, body; placeholders supported
- AI Generate per step + template selector
- Load sample drip (3-step welcome series)
- Enroll contacts; background scheduler sends emails automatically
- View/delete campaigns

### Automations
- Out-of-Office: save a date range, active preference, channels, and SMS/email response text
- After-Hours: save an overnight time window, active preference, channels, and response text
- Current responder status: inbound SMS is connected — the Twilio webhook stores inbound texts and the auto-responder sends SMS replies for out-of-office/after-hours settings. Inbound email processing is not connected, so email auto-replies are not sent yet
- Birthday Greeting: the daily scheduler currently sends a fixed email around 9 AM ET to matching contacts and deduplicates by date; editable active/channel/message/send-time settings are saved for future delivery support and are not all used by the current scheduler
- Channels: SMS only, Email only, or SMS + Email. SMS sends via the configured Twilio account; mock mode only applies when `MOCK_SMS=true`
- Dedicated guided tour explains each card, placeholders, testing, and current delivery limitations

### Analytics (Reports)
- Tabs: Dashboard, Messages, Text Blast, Automations, Auto Responders
- KPIs: Booked, Confirmed, Cancelled, Contacts, Campaigns, SMS, Emails, Templates
- Charts: appointments by date, by service, by preparer, SMS/email activity
- Date range filter (7/30/90 days)
- AI Revenue Insights with priority + recommendations

### Booking
- Located in the sidebar's MAIN section alongside the other core CRM workflows
- Full calendar (Day/Week/Month views)
- Create/edit/cancel appointments (tax + realty) through the real DPS API connection
- Realty rows have normalized IDs and explicitly retain their booking type, so edit/confirm/cancel requests use the realty endpoints rather than the tax endpoints
- Realty confirmation is available directly from the CRM; realty rows also remain visible in All Appointments
- Tax and realty appointments can be imported as real CRM contacts, with server-side appointment verification against the appropriate DPS collection
- AI Schedule (natural language → auto-fill + auto-book); corrected the auto-book status handling so it no longer calls an undefined state setter
- Find existing contact + auto-fill client details
- Block out time (lunch, meetings); blocked time is enforced again by the DPS API at final submission
- 15-minute slot increments and dynamic office hours matching the public DPS schedule (tax-season Saturday opens at 10 AM)
- Public 90- and 120-minute bookings retain valid duration options when edited in the CRM
- Notes field with suggested note chips
- AI Prep Brief renders as structured, labeled sections with icons and nested bullets instead of an unstructured block of text; the appointment's client name, phone, email, and message are passed into the brief request
- Color-coded by preparer; real estate in teal
- Admin/secretary calendar visibility is distinguished from individual-preparer filtering in the frontend

### Staff Management (Admin)
- Invite staff (email + one-time setup link, 24h expiry)
- Deactivate/reactivate accounts; cannot deactivate self
- Role-based access (admin/staff)

### Help
- Comprehensive guides for every CRM feature (icons + cards)
- Typing in the Help search filters the knowledge base live (e.g., “booking” immediately shows the Booking guide), with a match count, clear action, and a no-results message
- Pressing Enter or the search button asks the AI assistant; answers render with formatted bold text, bullet lists, and numbered steps instead of raw markdown

### Settings
- Account and app settings
- Light/Dark Mode toggle in the sidebar footer, with full labels when expanded and an icon-only button when collapsed; theme choice persists across pages and reloads

### Onboarding Tour
- Each page has a guided tour; click ? button anytime
- Drip Campaigns tour breaks setup into readable cards for adding an email, setting delays, writing subject/body, and personalizing with placeholders, including bullet lists and a concrete example email
- Automations tour covers Out-of-Office, After-Hours, Birthday Greeting, channels, placeholders, testing, and an honest explanation of current delivery limitations

### AI Chat (DPS CRM Assistant)
- Ask anything about the CRM; knows all features

### Public DPS Website Assistant
- Updated alongside the DPS booking/email work with the same current office hours and booking guidance used by the CRM
- Customer-friendly suggested questions, concise bullets/steps, safe website links, conversation context, and clear missing-confirmation-email help
- Instant answers for common business questions, Groq for other questions, and useful DPS fallback responses if the AI provider is unavailable
- DPS booking responses now report confirmation-email failures so customers know when a booking saved but its email did not send

### AI Performance (LLM Cache)
- All Groq calls go through an in-memory response cache (`backend/services/llmCache.js`)
- Identical requests (same prompt + settings) served instantly from memory for 10 min
- Concurrent identical requests coalesced into a single upstream Groq call
- Available-models list is cached too (no `/models` fetch on every AI call)
- Failed/"high demand" responses and empty strings are never cached
- LRU-bounded (200 entries) with periodic expiry sweep — no unbounded memory growth
- Config: `LLM_CACHE_TTL_MS`, `LLM_CACHE_MAX_ENTRIES`, `LLM_CACHE_DISABLED`
- Inspect/clear: `GET /api/ai/cache-stats`, `POST /api/ai/cache-clear`
- Hardened JSON extraction (`parseLlmJson`) handles code fences, surrounding prose,
  trailing commas, and single quotes across all AI endpoints

### Rust/WASM Compute Core
- Production contact search is powered by Rust/WASM (`frontend/wasm-search/`), loaded lazily with a JS fallback when WASM is unavailable
- The expanded crate also exports relevance ranking, dashboard aggregation, analytics aggregation, booking slot generation, conversation filtering, drip scheduling previews, and RFC-4180 CSV parsing
- These additional compute exports have Rust unit coverage and are being wired into pages incrementally; current production contact search remains wired, while existing page JavaScript remains the fallback for the other functions
- Booking slots follow the same published schedule and exact-start conflict behavior as the DPS API, including the 10 AM tax-season Saturday opening
- **54 Rust tests pass**, including calendar-wide slot comparisons, ranking/search membership, chronological dashboard ordering, analytics row shapes, malformed-input handling, and drip schedules
- Compiled with wasm-pack to `frontend/public/wasm/search_wasm.js` + `.wasm`
- Build: `cd frontend && npm run build:wasm` (requires Rust + wasm-pack)
- Test: `npm run test:wasm` (Rust) and `node test-search-engine.mjs` (JS fallback)

## Real Dashboard & Contact Verification

Read-only tests use the actual CRM app, real MongoDB, and a real active staff account. They create no messages, emails, contacts, or documents:

```bash
cd backend
npm run test:dashboard:real
npm run test:documents:real
```

- `test:dashboard:real` verifies the five newest messages and emails against MongoDB IDs, bodies/subjects, recipients, and timestamps.
- `test:documents:real` verifies direct client links, duplicate-email document resolution, clear 409s for truly unlinked contacts, and same-email contact email histories.
- Verified results include the duplicate contact returning HTTP 200 with its two shared-client documents, the linked contacts returning their real documents, and contact email histories matching MongoDB.

## Real Booking Integration Verification

The DPS repository now includes a real cross-application integration test:

```bash
cd "../DPSTAX-website-ideas/DPS-FINAL-TAX/Backend"
npm run test:booking:real
```

It starts the actual DPS and CRM applications, uses both real MongoDB connections and a real active CRM staff account, and exercises the complete tax/realty booking lifecycle through the same authenticated proxies used by this CRM. It does not use a mock database.

Verified flow:
- Real tax and realty creation in MongoDB
- CRM visibility of both bookings with normalized IDs
- Duplicate realty rejection
- Realty → real CRM contact import and test-contact deletion
- Staff block-time enforcement
- Manage-link lookup, same-slot reschedule, and cancellation
- CRM realty edit, confirm, and cancel
- Complete test-data cleanup

For safety, test email delivery is suppressed and `CRM_DISABLE_SCHEDULERS=true` prevents unrelated campaign/birthday/drip sends. `backend/server.js` still starts all schedulers normally in production. The CRM app is exported for integration testing and only opens its normal listening port when `server.js` is run directly.

## Tech Stack Details

- **Frontend:** React, Vite, React Router, React Bootstrap, React Icons, Recharts, CSS
- **Backend:** Node.js, Express, MongoDB (Mongoose), JWT, CORS
- **Email:** Resend
- **AI:** Groq (LLM) with in-memory response cache
- **Search:** Rust → WebAssembly (wasm-pack), JS fallback
- **Hosting:** Render (static site + web service)














