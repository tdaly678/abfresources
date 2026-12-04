# ABF Email Worker — Deployment Guide

> **Also the site's API layer since 2026-08-03.** `src/api.js` serves `/api/*`:
> it is the ONLY thing that talks to Airtable on behalf of the browser (the PAT
> is a worker secret, never client-side). It verifies the site password, admin
> PIN, and last-4-of-phone sign-in server-side, issues signed HMAC session
> tokens (`SESSION_SECRET`), enforces per-table/per-owner write rules, strips
> phones/emails from anonymous responses, and rate-limits via the `RATE` KV
> namespace (create with `npx wrangler kv namespace create RATE`, paste the id
> into `wrangler.toml`). Extra secrets: `SESSION_SECRET`, `ROCK_ACCESS_HASH`
> (sha256 of the /bri board password). Deploy + rotation checklist:
> `SCHEDULING_TODO_TOM.md`, 2026-08-03 section.

A Cloudflare Worker that polls Airtable every 5 minutes and sends transactional emails via **Brevo** (migrated from SendGrid 2026-07-30 after SendGrid sunset its free plan and the account hit "Maximum credits exceeded") for these event types:

- **A.** New teaching request → email teacher
- **B.** Teacher responded (Accepted / Declined / Counter-Proposed) → email leader
- **D.** New feedback response → email teacher
- **E.** Unanswered-request reminder → nudge whoever the request is waiting on, every 4 days (4 × 24h) until it's answered, during the 7am hour America/New_York. Pending nudges the teacher; Counter-Proposed nudges the leader. After 4 reminders (~16 days) with no answer, or once the earliest requested Sunday has passed, the request is auto-closed and both sides are emailed. (Added 2026-07-30; recurring and two-directional since 2026-08-06; cadence changed from 5 days to 4 days 2026-12-04.)

Every outgoing email is BCC'd to `daly@lefc.net` (the `BCC_EMAIL` var in `wrangler.toml`) for admin visibility.

### Watcher CCs (added 2026-11-30)

Some recipients have someone who should see everything sent to them. `WATCHER_CCS` in `wrangler.toml` `[vars]` is a JSON object mapping a recipient's address to the addresses to CC:

```toml
WATCHER_CCS = '{"a.garver@lefc.net":["btravis@lefc.net"]}'
```

Today's one entry: **Allie Garver** (Global Partner Visits, the `LEFC Mobilization` Teacher record) → **Bob Travis**, her boss. Every scheduling email or reminder with Allie on the To line (new request, pending reminder, withdrawn, counter-proposal resolved, auto-close, one-month heads-up) also goes to Bob as a **visible CC**. Emails not addressed to Allie never CC Bob.

- Applied inside `sendgridSend` and `sendgridSendMulti` (via `planRecipients`), so every current and future flow gets it with no per-flow code.
- Dedupe order is To, then CC, then BCC: an address on To is not repeated, and anything on CC is removed from BCC.
- If the watched address is only on BCC (never To), the watcher is **not** added, because a visible CC would reveal a hidden recipient. The worker logs `WATCHER skip:` instead.
- Live sends that apply a watcher log `WATCHER cc:` with the To/CC addresses and subject, so `wrangler tail -c wrangler.toml` shows it working.
- **Keep in sync:** the key must equal the `Email` on the watched person's Teachers record in Airtable (matched case-insensitively). If Allie's address or the Mobilization coordinator changes, update this var, `MINISTRY_DISPLAY` and `GPV_TEACHER_EMAILS` in `src/index.js`, and `MINISTRY_ACCOUNTS` (plus the Home carousel `.hc-visitlist`) in index.html together, then redeploy.

### Global Partner Visit wording (added 2026-11-30)

Requests to the Global Partner Visits account are labeled as **Global Partner Visit requests**, not teaching requests, in every scheduling flow. `requestKind()` in `src/index.js` decides once per request and each builder takes the result as `kind` (default `TEACHING_KIND`). A request counts as GPV when the Teacher's email is `a.garver@lefc.net` (`GPV_TEACHER_EMAILS`), the Teacher record is named `LEFC Mobilization`, or the course title or class name starts with "Global Partner Visit". There is no dedicated Airtable field. Elder visits keep the teaching wording.

| Flow | GPV subject (example) |
|---|---|
| A new request | `Global Partner Visit request: Koinonia, Dec 6, 2026 (from Scott Galen)` (body: "asked you to schedule a Global Partner Visit in Koinonia") |
| A co-leader FYI | `FYI: Scott Galen sent a Koinonia Global Partner Visit request to the Global Partner Visits team, Dec 6, 2026` |
| B response to leader | `LEFC Mobilization accepted your Global Partner Visit request, Koinonia` (counter: `... suggested different Sundays for your Global Partner Visit request, Koinonia, Dec 13, 2026`) |
| B counter resolved | `Confirmed: Global Partner Visit in Koinonia, Dec 13, 2026` / `Scott Galen declined the Sundays you suggested for the Global Partner Visit in Koinonia` |
| B withdrawn | `Scott Galen withdrew their Global Partner Visit request for Koinonia` |
| E pending reminder | `Reminder: Scott Galen is waiting on your Global Partner Visit request, Koinonia, Dec 6, 2026` |
| E counter reminder | `Reminder: LEFC Mobilization suggested different Sundays for your Global Partner Visit request, Koinonia, Dec 13, 2026` |
| E auto close | `Closed: Scott Galen's Global Partner Visit request for Koinonia, Dec 6, 2026` |
| F heads-up | `One month out: Global Partner Visit in Koinonia, Dec 6, 2026` |

GPV emails greet "Global Partner Visits team", label the course row "Visit", and contain no em dashes. Regular teaching emails are byte-identical to before. `/run/fyi-copy` passes no `kind`, so its copies keep the original teaching wording. Dry-run log lines for A, B, E, E-close and F include `gpv`. Local checks (no network, no mail): `node worker/test/gpv-wording.test.mjs`.

### FYI copies to Bob Travis (one-shot, added 2026-11-30)

`POST /run/fyi-copy` sends Bob copies of the most recent email Allie got for three requests from before the watcher CC existed. The list is fixed in code (`FYI_COPY_ITEMS` in `src/index.js`):

| Request | Original email | Sent to Allie |
|---|---|---|
| REQ-MVY8V8QV | Flow E pending reminder (second), Branches, Jan 10, 2027 | Thu Nov 12, 2026, 7:05 AM ET |
| REQ-MWS0JV8T | Flow E pending reminder, Koinonia | Sat Nov 28, 2026, 7:00 AM ET |
| REQ-MWWGP8ME | Flow A new request, Koinonia, Dec 6, 2026 | Wed Nov 25, 2026, 1:35 PM ET |

How each copy is built:

- Re-rendered with the real templates (`buildReminderEmail` / `buildNewRequestEmail`) from the request's current Airtable record, the same lookups the cron flows do. The reminder's "waiting N days" is measured to the original send time, not today.
- Subject is `FYI: ` plus the original subject, unchanged (historical em dashes kept).
- One line at the top: "This is a copy of the email sent to Allie on Thursday, November 12, 2026."
- **Every link is stripped.** The portal button and the plain-text portal URL become "Action links omitted from this copy." Flow A's "Reply to this email to respond to X directly" line is left out, since the copy's Reply-To is noreply.
- To Bob only, BCC the admin address (`FYI_COPY_BCC`, same as `BCC_EMAIL`), From and Reply-To the noreply sender. Allie is on no line, so `WATCHER_CCS` never fires.
- Per-email `checks` in the response (and a `FYI-COPY checks:` log line) assert To is only Bob, CC is empty, Allie is absent, and the bodies contain no URLs. A real send refuses to run if any check fails, and if any of the three requests can't be loaded nothing is sent.

Sent state is KV `fyi-copy:<Request ID>` in the `RATE` namespace, no expiry. A stamped item is skipped and reported as already sent. Dry runs write nothing. The route never touches request stamps (`Created Email Sent At`, `Reminder Sent At`, ...) and never runs the cron flows.

Call it with the usual `x-trigger-auth: $MANUAL_TRIGGER_AUTH` header and a curl User-Agent (`-A`), `POST .../run/fyi-copy?dry=1` to preview, the same URL without `dry=1` to send. No auth returns 403; any method other than POST returns 405.

Replaces the Airtable Automations approach (which required a paid Team plan to enable Run-script).

---

## Total cost at expected volume: $0/month

- Cloudflare Workers free tier (100k req/day): we use ~300/day max
- Brevo free tier (300 emails/day): we use ~50/year
- Airtable API: included in Free plan

---

## One-time setup (~15 min)

### 1. Add four fields to Airtable

Open the base at <https://airtable.com/appTpp1agJQqoId07>.

**Requests table** — add three fields:

| Field name | Type |
|---|---|
| `Created Email Sent At` | Date with time |
| `Last Status Emailed` | Single line text |
| `Last Status Email Sent At` | Date with time |
| `Reminder Sent At` | Date with time *(added via API 2026-07-30 for flow E — already exists)* |

**Feedback Responses table** — add one field:

| Field name | Type |
|---|---|
| `Email Sent At` | Date with time |

These are the worker's "have we already sent this email?" markers. The worker queries records where these are blank, sends emails, then sets them.

### 2. Create an Airtable Personal Access Token

<https://airtable.com/create/tokens> → **Create new token**

- **Name:** `LEFC ABF Email Worker`
- **Scopes:** `data.records:read` and `data.records:write`
- **Access:** add the `ABF Scheduling` base only (not all bases)
- **Click Create**, copy the token.

### 3. Install Wrangler CLI

```bash
npm install -g wrangler
wrangler login
```

This opens a browser window; sign in to your Cloudflare account.

### 4. Deploy the worker

From the project root:

```bash
cd worker
wrangler deploy
```

First deploy will give you a URL like `https://abf-email-worker.YOUR-SUBDOMAIN.workers.dev`. Note it.

### 5. Set the two secrets

```bash
wrangler secret put AIRTABLE_TOKEN
# paste the Airtable PAT from step 2

wrangler secret put BREVO_API_KEY
# paste the Brevo transactional API key (Brevo → Settings → API Keys)
```

The sender in `FROM_EMAIL` (wrangler.toml) must be verified in Brevo — either as a single sender (daly@lefc.net) or via domain authentication for abfresources.com.

Optional third secret if you want to use the manual `/run` endpoint:

```bash
wrangler secret put MANUAL_TRIGGER_AUTH
# pick any random string — used as the x-trigger-auth header
```

Results password for the WBF survey page `/wbfresults` (added 2026-11-30). `POST /api/survey/fbresults` returns 503 until it is set; never put the value in code or commits:

```bash
npx wrangler secret put WBF_RESULTS_PASSWORD -c wrangler.toml
```

### 6. Test in DRY_RUN mode first

The worker's `wrangler.toml` ships with `DRY_RUN = "false"`. To test safely, change it to `"true"`, redeploy, and verify the worker runs without sending real emails.

```bash
# Edit wrangler.toml: DRY_RUN = "true"
wrangler deploy
```

Watch logs in real time:

```bash
wrangler tail
```

The cron fires every 5 min. You should see lines like:

```
ABF email worker run complete {"newRequests":0,"statusChanges":0,"newFeedback":0,"errors":[]}
```

To force a run immediately:

```bash
curl -X POST -H "x-trigger-auth: $YOUR_MANUAL_TRIGGER_AUTH" \
  https://abf-email-worker.YOUR-SUBDOMAIN.workers.dev/run
```

When test data is present, expect `DRY_RUN A:`, `DRY_RUN B:`, `DRY_RUN D:`, `DRY_RUN E:`, `DRY_RUN E-close:` or `DRY_RUN F:` log lines showing the recipient, any visible `cc`, and the subject without actually sending.

Since 2026-11-30 a dry run (the `DRY_RUN` var or `POST /run?dry=1`) **writes nothing**: no `Created Email Sent At`, `Last Status Emailed`, `Reminder Sent At` or `Email Sent At` stamps, no auto-close, no flow F KV marker. Before that, flows A, B, D and E stamped in dry mode, so a dry run silently swallowed the real email on the next live tick.

### 7. Flip to live

Change `DRY_RUN` back to `"false"` in `wrangler.toml` and redeploy:

```bash
wrangler deploy
```

The next cron tick will send real emails for any pending records.

---

## Rock Ideas & Feedback notifications (`/bri`)

This same worker also powers immediate email alerts for the **Rock Ideas & Feedback**
board at abfresources.com/bri (separate from ABF — it just shares this worker + SendGrid
sender). Unlike the three cron flows above, this one is **push, not poll**: the `/bri`
page calls the worker the instant something happens, so the email is immediate.

- **Endpoint:** `POST /rock-notify` (CORS-enabled, no auth — see note below)
- **Triggers & routing:**
  - **New ticket** → the **whole team** (everyone in `ROCK_NOTIFY_EMAILS`), minus the submitter.
  - **New comment** → only **that ticket's people**: its submitter + everyone who upvoted it,
    minus the comment's author. The subscriber list is derived server-side from Airtable
    (the ticket's `Submitter Email` + the `Voter Email`s on its votes).
  - Votes and resolve/reopen do **not** email.
- **Recipients / allowlist:** the `ROCK_NOTIFY_EMAILS` var in `wrangler.toml` is both the
  "whole team" list and the allowlist — the endpoint can only ever mail addresses in it,
  never arbitrary ones. **Must match the `ROSTER` in `bri/index.html`.**
- **DRY_RUN** applies here too — logs `DRY_RUN ROCK:` instead of sending.

**Connect the page to the worker (one step after deploy):** the page ships with
`NOTIFY_URL = ''`, so it works but sends nothing. After `wrangler deploy` gives you the
worker URL, open `bri/index.html`, set:

```js
const NOTIFY_URL = 'https://abf-email-worker.YOUR-SUBDOMAIN.workers.dev/rock-notify';
```

then push. To test: `curl -X POST -H 'Content-Type: application/json' \
  -d '{"type":"ticket","title":"Test","submitter":"Tom","priority":"High","description":"hi"}' \
  https://abf-email-worker.YOUR-SUBDOMAIN.workers.dev/rock-notify`

> **Security note:** the endpoint has no auth so the static page can call it. Because
> recipients are hard-fixed server-side, the only possible abuse is someone spamming
> those two inboxes — same risk posture as the base-scoped Airtable token already in the
> page. If that ever becomes a problem, add a shared-secret header check.

---

## End-of-survey AI feedback report (flow G, added 2026-11-23)

When a feedback survey closes, the worker asks Claude for a pastoral synthesis of the responses and emails it to the Teachers linked on the form, with `BCC_EMAIL` (daly@lefc.net) as a visible CC, from `noreply@abfresources.com` via Brevo. Code: `processClosedFeedbackReports`, `runManualReport`, `generateFeedbackReport`, `resolveReportRecipients`, `reportGreeting`, `buildReportData`, `callClaudeForReport`, `buildFeedbackReportEmail` in `src/index.js`. Design rules: `feedback/REPORT_DESIGN.md`.

- **Recipients (revised 2026-11-24, Tom's call):** only the Teachers linked on the Feedback Form's `Teacher` field (all of them, in link order). Class ABF Leaders are **not** included any more. Deduped by email, case-insensitive (`sameEmail`). Teachers with no email are left off and listed in the dry run as `skippedNoEmail`. One email, all teachers on To so they can see each other (`sendgridSendMulti`). The admin (`BCC_EMAIL`, daly@lefc.net) is a **visible CC** via the new `extraCcs` option (Brevo `cc` array), not a BCC, and is left off CC if already on To (`reportCcs`). This flow sends no BCC. Other flows keep their BCC behavior; `extraCcs` is opt-in and only flow G passes it. A real send with zero To recipients fails like any other error. A co-teacher gets the report only by being linked as a second Teacher on the form. The `Teachers` back-link on ABF Classes is **not** used: it comes from `Teachers.Home Class`, so it lists teachers who attend that class, not the survey's teachers. For 11403 the recipients are Josh and Dan Bailey.
- **Greeting:** "Hi Joshua and Dan," / "Hi Josh, Dan, and Kurt,". Each recipient is named by their `MINISTRY_DISPLAY` greeting if they have one, otherwise by first name; duplicates collapse. One short line: "your survey has closed. Here is the short version."
- **Compact visual layout (2026-11-24, after Tom saw the 11403 dry run).** Goal: visuals instead of raw numbers, and the whole email prints on **two letter pages or fewer** (no cover page; design borrowed from Tom's handmade MOSAIC summary). Rendered by the worker, top to bottom: steel banner (`reportShell`: LEFC|U, survey title, one meta line with class, closed date, response count); dark stat chips (`reportStatChipsHtml`: responses, overall nourishment, understanding deepened if present, highest other score); one row per rating (`reportScoresHtml`: short dimension label, average-vs-max bar, colored score chip, tiny 1..max spread of counts); stacked bars for choice questions like pace and sessions attended (`reportChoicesHtml`; pace colored by distance from "Just right"); less/about right/more bars per component (`reportDialsHtml`, skipped if ratings + choices + components would pass `REPORT_ROW_BUDGET = 20` rows); then the model's section, then a one-line AI note and a small portal button. Short labels come from `REPORT_SHORT_LABELS` (REPORT_DESIGN.md dimension names, keyed by question id) with a trimmed-label fallback. Chip tones (`ratingTone`): steel at 90% of max or better, gold/olive mid, terra under 70% or a lowest score under 80% that sits 10 points below the rest. Email-safe only: tables, inline styles, `width` attributes, `&nbsp;` in bar cells, no SVG or JS. The `<style>` block in the head is print-only polish (`@page` letter 0.5in, no breaks inside rows/chips/quotes); nothing depends on it. `brandShell` is unchanged for every other email. Sample render of the full Series template (7 ratings, attendance, 8 components, 340 model words) printed to exactly 2 pages in Chrome.

- **Secret:** `ANTHROPIC_API_KEY` (`npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.toml`). If it is missing, flow G logs an error and skips; the other flows are unaffected.
- **Model:** `claude-sonnet-5-5`, `anthropic-version: 2026-10-21`, `max_tokens` 4000 (a ceiling; the written section targets 180 to 280 words, and a `max_tokens` stop is a failure, never a partial send), `output_config.effort: "medium"`. No temperature or thinking params (Sonnet 5.5 rejects them). Token usage is logged as `G usage: {...}`.
- **Schedule:** runs on the first cron tick of each UTC hour (minute < 5), at most 2 surveys per tick. `POST /run` never generates or sends reports.
- **Auto-send rules:** `Closes At` has passed (full timestamp) AND is strictly after `REPORT_AUTO_SEND_CUTOFF = 2026-11-23T22:00:00.000Z` (5 PM ET, Nov 23 2026), not a question-box form, at least 1 real response (submitter names starting `test - automation` don't count), `Report Sent At` blank, attempts under the cap. Surveys that closed before the cutoff (11403, 30334, 25125, 64270) and surveys with no `Closes At` never auto-send.
- **Anonymity:** respondent names and emails never go to the model; respondents are "Respondent 1..N". The score table is computed in the worker, not by the model. The model writes the narrative only, as an email-safe HTML fragment; the worker strips scripts, styles, SVG, images, event handlers and em dashes before sending.
- **Airtable columns** (Feedback Forms): `Report Sent At` (date+time), `Report Started At` (date+time, the lock), `Report Attempt Count` (number), `Report Last Error` (long text), `aiReportHtml` (long text). The job creates missing ones through the Metadata API on first need (cached per isolate for 6 h). If the token lacks `schema.bases:write` it logs which columns to add by hand and keeps working off KV.
- **Lock and retries:** before calling Claude the job stamps `Report Started At` and bumps `Report Attempt Count`. A lock under 15 minutes old is skipped; an older one is treated as stale and retried. A failure writes `Report Last Error`, leaves `Report Sent At` blank, and the next hourly run retries, up to 5 attempts total. `Report Sent At` and `aiReportHtml` are written only after Brevo accepts the email. All state is mirrored to KV key `report:<formRecordId>` (RATE namespace) so a missing column can't cause a double send; with neither KV nor a `Report Sent At` column the job refuses to send. To retry a capped form, lower `Report Attempt Count` in Airtable and delete the KV key, or use the manual trigger.
- **DRY_RUN=true** makes the cron log `DRY_RUN G:` candidates without calling Claude.

### Process: how a survey gets its report automatically

Nothing needs to be done per survey. The cron is still `*/5`, but flow G only runs on the first tick of each UTC hour. On that tick it picks up every Feedback Form where:

1. `Closes At` (full UTC timestamp) has passed;
2. `Closes At` is strictly after `REPORT_AUTO_SEND_CUTOFF` (`2026-11-23T22:00:00.000Z`);
3. the form is not a question-box form;
4. there is at least one real response;
5. `Report Sent At` is blank (and the KV mirror agrees), the attempt count is under 5, and no lock under 15 minutes old is held.

It then emails the report to every Teacher linked on the form, CC daly@lefc.net. At most 2 surveys per tick; failures retry hourly.

**For a new survey to auto-send it needs:** an end date (`Closes At`) after the cutoff, at least one linked Teacher with an email on record, and at least one real response. Question-box forms never auto-send. A survey with no `Closes At` never auto-sends.

**Next automatic one:** Andrew (Drew) Huber, Mosaic 2026 Ecclesiastes, slug `77467`, closes Dec 12, 2026 at 6:21 PM America/New_York. The report should go out on the first hourly tick after that (about 7:00 PM ET), as long as the worker is deployed with `ANTHROPIC_API_KEY` set. Preview it any time with a dry run.

**Manual preview / send** (header `x-trigger-auth: <MANUAL_TRIGGER_AUTH>`):

- `POST /run/report?slug=SLUG&dry=1` previews: calls Claude, returns the JSON below, sends nothing, stamps nothing. Works even while the survey is still open.
- `POST /run/report?slug=SLUG` sends for real and stamps `Report Sent At` (and KV). Closed surveys only. Bypasses the cutoff and the attempt cap.
- Add `resend=1` to send again after a report already went out.

**Tracking columns may still be missing.** If the Metadata API returns 403 (PAT without schema scope), the five report columns can't be created automatically. KV (`report:<formRecordId>`) still prevents a double send until the columns are added by hand.

**Manual trigger** (same `MANUAL_TRIGGER_AUTH` as `/run`):

```bash
# Preview: calls Claude, returns JSON (shape below). Sends nothing and writes
# no record data (no lock, no Sent At, no aiReportHtml, no KV). It does a fresh
# schema check and may CREATE missing report columns if the PAT allows it.
curl -s -X POST -H "x-trigger-auth: <MANUAL_TRIGGER_AUTH>" \
  "https://abf-email-worker.tdaly678.workers.dev/run/report?slug=11403&dry=1"

# Real send: survey must have closed. Ignores the cutoff and the attempt cap.
# Refuses if already sent unless &resend=1, and refuses question-box forms.
curl -s -X POST -H "x-trigger-auth: <MANUAL_TRIGGER_AUTH>" \
  "https://abf-email-worker.tdaly678.workers.dev/run/report?slug=11403"
```

Dry-run response shape:

```json
{
  "slug": "11403", "formId": "rec...", "formTitle": "...",
  "recipients": [{ "name": "...", "email": "...", "role": "teacher" }, { "name": "...", "email": "...", "role": "teacher" }],
  "to": ["...", "..."],
  "cc": ["daly@lefc.net"],
  "skippedNoEmail": [{ "name": "...", "role": "teacher" }],
  "subject": "[LEFC|U] Your feedback report for ...",
  "responses": 12, "model": "claude-sonnet-5-5", "usage": { "input_tokens": 0, "output_tokens": 0 },
  "dryRun": true, "wouldSend": true, "sent": false,
  "html": "...", "plain": "...",
  "reportFields": { "present": ["Report Sent At", "..."], "missing": [], "created": [], "error": "" }
}
```

`recipients` and `to` are the form's teachers only. `cc` is `[BCC_EMAIL]`, or `[]` if that address is already on To or unset. There is no `bcc` key for this flow. `wouldSend` is true iff `to` has at least one address. `reportFields` covers the five tracking columns; if the Metadata API can't be read, all five are listed as missing and `error` says presence is unknown (state then lives in KV). Real sends return the same `reportFields` (from the cached check).

To list just the recipients: `... | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["to"], d["cc"], d["reportFields"])'`. To read just the HTML: `... | python3 -c 'import json,sys; print(json.load(sys.stdin)["html"])' > report.html`.

---

## Cleanup of synthetic test data

I created one synthetic Feedback Response during the Airtable Automation attempt (Submitter Name: "TEST - automation setup", linked to the Bailey form). The worker code skips email sending for any submitter name starting with `TEST - automation` so the real teacher (Joshua Bailey) won't get a stray email — but the row itself can be deleted from the Feedback Responses table whenever you want.

Also recommend deleting the older "ABF Resources" full-access SendGrid API key once the worker has been verified working.

---

## How it works (reference)

The worker exports two handlers:

- `scheduled()` — fires on the cron defined in `wrangler.toml` (every 5 min)
- `fetch()` — manual trigger via `POST /run` with an auth header

Both run the same three processors:

- `processNewRequests()` — finds Requests where `Created Email Sent At` is empty, looks up the linked Teacher / Leader / Class via the Airtable API, builds a branded LEFC|U HTML email, sends via SendGrid, sets `Created Email Sent At = now()`.
- `processStatusChanges()` — finds Requests where Status is `Accepted` / `Declined` / `Counter-Proposed` AND `Last Status Emailed != Status`. Sends to the leader. Sets `Last Status Emailed = current Status`. This handles the case where a request bounces between statuses (e.g., declined then re-accepted) by re-emailing each transition.
- `processNewFeedbackResponses()` — finds Feedback Responses where `Email Sent At` is empty, walks the Form link to find the Teacher, sends to the teacher.
- `processPendingReminders()` — finds Requests still `Pending` or `Counter-Proposed` whose original notification went out, and nudges whoever the request is waiting on every 4 days (`REMINDER_EVERY_HOURS = 4 * 24`). Age is measured from `Created At` (Pending) or `Responded At` (Counter-Proposed); `Reminder Sent At` is a rolling stamp, so the next nudge is due more than 96 hours after the last one (or after phase start if there is no stamp yet). Pending nudges the teacher; Counter-Proposed nudges the leader. On the cron it only fires during the **7am hour America/New_York**; manual `POST /run` bypasses the hour gate so you can test on demand. After `REMINDER_MAX` (4) derived nudges (~16 days) with no answer, or once the earliest requested Sunday has passed, the request is auto-closed and both sides are emailed. The 30-day upcoming-class heads-up (`UPCOMING_REMINDER_DAYS`) is a separate flow and is unchanged.

- `processClosedFeedbackReports()` — flow G, cron only, hourly. See the section above.

All the handlers are independent and idempotent — failures in one don't block the others, and re-running the worker won't duplicate emails (the "sent at" markers prevent it).

---

## Maintenance

- **Logs:** `wrangler tail` for real-time. Cloudflare Dashboard → Workers → abf-email-worker → Logs for historical (last 24h on free plan).
- **Modifying email copy:** edit the `buildXxxEmail()` functions in `src/index.js`, then `wrangler deploy`.
- **Changing cron frequency:** edit the `crons` array in `wrangler.toml`. `*/5 * * * *` is every 5 min; `*/1 * * * *` would be every 1 min.
- **Pausing without uninstalling:** flip `DRY_RUN = "true"` and redeploy. Worker still runs, but nothing sends.
- **Rotating API keys:** `wrangler secret put SENDGRID_API_KEY` (overwrites). Same for `AIRTABLE_TOKEN`.

---

## File map

```
worker/
├── README.md          ← this file
├── wrangler.toml      ← Cloudflare Worker config (cron, env vars)
└── src/
    └── index.js       ← worker code (~280 lines, single file)
```

---

## Troubleshooting

**"Airtable query failed: 401"** — token invalid or doesn't have access to this base. Check the PAT's scopes and base list.

**"Airtable query failed: 422"** — formula references a field that doesn't exist. Likely the `Email Sent At` / `Created Email Sent At` / `Last Status Emailed` fields aren't added yet. Add them per Step 1 above.

**"SendGrid failed: 401"** — SendGrid key invalid. Run `wrangler secret put SENDGRID_API_KEY` again with a fresh key.

**"SendGrid failed: 403"** — sender not verified. The from-address must match a verified Single Sender in SendGrid (currently `daly@lefc.net`).

**Worker runs but no emails go out** — check `DRY_RUN` value in the dashboard. If `"true"`, the worker is logging instead of sending.

**Same email keeps re-sending** — the "Email Sent At" marker isn't being set. Most likely cause: token doesn't have `data.records:write` scope. Re-create with both read + write.
