# ABF Resources — Project Notes

This file is the persistent context for the **ABF Leader Resources** project. Future Claude sessions: read this first.

---

## What this project is

A static resource hub for ABF leaders and teachers at **Lancaster Evangelical Free Church (LEFC)**, hosted at **[abfresources.com](https://abfresources.com)**. Built and maintained by Tom Daly (daly@lefc.net).

ABF = Adult Bible Fellowship — Sunday-morning lay-led small groups built around Scripture, community, and care. There are **8 active ABFs across 2 services**.

The site exists to **equip and support lay leaders** so they can serve autonomously and faithfully — supported by pastoral staff, but never dependent on it. Every design decision should reflect that conviction.

---

## Brand

Adult ministry at LEFC is branded **LEFC|U**, not "LEFC Adults." The "LEFC|U" badge previously in the site header was replaced by a terra-red **"Teacher & Leader Sign In"** call-to-action when nobody's signed in. Visual identity = warm browns, deep red, gold.

For all ABF / adult-ministry materials (presentations, flyers, social, docs), use the **LEFC|U** sub-brand. The `lefc-branding` skill has the full brand spec.

---

## Audience split (standing rule)

ABF training, walkthrough, and onboarding materials are produced **separately for leaders and teachers** — not one combined piece. Their workflows differ:

- **Leaders** view the Teacher Availability grid, send teaching requests, track My Requests.
- **Teachers** manage My Availability (Sept–June Sunday grid), respond to Incoming Requests (both on the Scheduling tab), edit their courses on the Courses tab, and fill out My Profile on the Teachers tab.

A combined video forces both audiences to sit through content that isn't theirs. Default: split. The user has confirmed this preference.

---

## Site sections (top-level nav)

1. **ABF Classes** — directory of current classes by service (1st: Philippians, Faith Builders, Koinonia, Branches, Roots, Mosaic; 2nd: Agape, Synago). Room assignments (updated 2026-08-10): A3 = Faith Builders (1st) + Agape (2nd); A4 = Roots (1st) + Synago (2nd); A5 = Koinonia; A6 = Philippians; D6 = Mosaic; D7 = Branches. D5 is tagged ABF but has no class assigned. A1/A2 are multi-use, not ABF.
2. **Key Dates** — no-meeting Sundays, summer break, Easter, ABF resume dates.
3. **Resources** — Training Videos (For New Leaders / For Existing Leaders / For New Teachers), Articles, Online Studies (renamed from "Online Courses" July 2026; Joshua WBF Spring 2026, plus Tutorials). *Default subsection on load: Training Videos.* **Class Videos** (added 2026-10-26, series-first since 2026-11-02) is a fourth LEFC|U subsection: class recordings grouped by series (first: Branches' "Christian Ambition", 2026). Public but quiet — no Home promo. Bookmark URL `/lefcu/class-videos?series=christian-ambition` (old `?abf=branches` and `/?tab=courses&lefcu=class-videos&abf=branches` links still work and normalize to it). **Adding a video is one line in `CLASS_VIDEOS`** in index.html (`{ series, date, min, vimeo | youtube | url, title?, note? }`); a new series is one line in `CLASS_VIDEO_SERIES` (`slug, name, abf, term, color`). Sessions number oldest first as Week 1, matching Online Studies.
4. **Teachers** — roster organized by stage (Veterans, Active, Up & Comers Years 2–3, Up & Comers Year 1). Also hosts **My Profile** (inline form, shown when signed in as a teacher; moved here from Scheduling July 2026).
5. **Courses** (tab id `catalog`) — top-level shared course catalog (added July 2026). Flat list with sort / teacher / weeks / topic-tag filters. Signed-in teachers see Edit/Remove on their own courses plus the add/edit form below the catalog ("Manage Your Courses"). Signed-in leaders see a **"Request this course"** button on each card that jumps to Scheduling → New Request with teacher + course pre-filled.
6. **Scheduling** (renamed from "Teacher Scheduling") — now purely send/receive: teachers get My Availability + Incoming Requests; leaders get Teacher Availability grid, New Request, My Requests. My Courses / My Profile / Available Courses moved out (see above).
7. **Feedback** — class feedback surveys with three templates (Class Standard, Topical, End-of-Series), public form (`?f=slug`), aggregate dashboard, printable PDFs. Architecture lives in `feedback/README.md`.
8. **Contact** — Tom Daly, daly@lefc.net.

---

## Architecture

- **Frontend**: static HTML at the root of this folder (`index.html`, `404.html`). Repo and token details: see memory `reference_github.md`.
- **Hosting (corrected 2026-08-17 — the earlier note here was wrong)**: served by a Cloudflare **Worker with static assets** named `abfresources`, *not* Cloudflare Pages and *not* GitHub Pages. There are **zero Pages projects** on the account (verified against the Cloudflare API). Both `www.abfresources.com` and the apex are Worker custom domains.
- **⚠️ A GIT PUSH DOES NOT DEPLOY THE SITE.** Every deployment's source is `wrangler` — there is no GitHub integration, no Workers Build, and no `.github/` workflow. Pushing is version control only; deploying is a separate manual step. Do not wait for a push to propagate — it never will. (On 2026-08-17 a commit sat live-invisible for ~50 minutes because of this note.) Full deploy recipe, including two non-obvious gotchas, is in memory `reference_cloudflare.md`; the short version, run on Tom's Mac:
  ```bash
  rm -rf /tmp/abfdeploy && mkdir -p /tmp/abfdeploy/public
  cd <clean clone> && tar --exclude='.git' --exclude='.wrangler' -cf - . \
    | (cd /tmp/abfdeploy/public && tar -xf -)
  cd /tmp/abfdeploy   # assets MUST be a subdir, or wrangler's own .wrangler/ cache gets published
  cp public/wrangler.jsonc .   # name, compat date, assets dir, and not_found_handling
  npx wrangler@latest deploy
  ```
  **Deploy with the config, not bare CLI flags (2026-11-15).** `wrangler.jsonc` sets `not_found_handling: "404-page"`. Without it the Worker returns an empty 404 for unknown paths, 404.html never runs, and every survey short link (`/12345`) is dead. That was the cause of the Nov 2026 "QR codes don't work" report. The three `25125/ 64270/ 87548/` stub folders were an earlier workaround for the same thing.
  `.git` must be excluded or the deploy hard-fails: the pack file is 43.6 MiB vs the 25 MiB per-asset limit. Allow ~40–60s for propagation after wrangler reports success.
  - **Canonical host is `www.abfresources.com`.** The apex `abfresources.com` 301-redirects to www. Note `abfresources.com/index.html` 307-redirects to `/`, so always test against `https://www.abfresources.com/` — the other forms return redirects with no body and can look like stale content.
  - **~~Known issue~~ RESOLVED (verified 2026-08-05):** the apex empty-`Location` redirect bug is fixed. A Redirect Rule named **"Apex to www"** now exists in the Cloudflare dashboard (Rules → Redirect Rules): custom filter `Hostname equals abfresources.com` → Dynamic redirect `concat("https://www.abfresources.com", http.request.uri.path)`, 301, preserve query string, placed First. Verified live: apex paths, `?f=` query strings, `/12345` short codes, and plain-http all redirect correctly to www with path intact. Don't recreate or "fix" this rule — it's correct as-is.
- **Backend (scheduling + feedback)**: Airtable. Schema is documented in `SCHEDULING_TOOL_AIRTABLE_SETUP.md`.
- **API proxy (added 2026-08-03)**: the browser NEVER talks to Airtable directly — all traffic goes through the Cloudflare worker's `/api/*` layer (`worker/src/api.js`). The Airtable PAT lives only in a worker secret. The worker verifies the site password, admin PIN, and last-4-of-phone sign-in **server-side**, issues signed HMAC session tokens, enforces per-table/per-owner write permissions, strips phones/emails from anonymous responses, and rate-limits via a KV namespace. **Never reintroduce an Airtable token into any HTML page.** The old embedded PAT (`pat1ppp…`) was rotated/revoked; it's still in git history but dead. Pages covered: index.html, /bri, /preaching, /cbsetup.html, /fieldsurvey(+results), /preachingprepsurvey(+results).
- **Auth (public since 2026-08-03)**: the shared front-page password gate was **removed** — the hub is now publicly viewable. Anonymous visitors get server-sanitized data only (no phones, emails, request messages, or feedback responses; the worker strips these). The `/api/gate` endpoint + `passwordHash` in Settings still exist (the gate can be re-enabled by restoring the `unlock()`-on-load guard in index.html), but the screen is no longer shown. To edit profile / availability / courses, or to send/respond to teaching requests, the user signs in as a specific person using **the last 4 digits of the phone number** stored in Airtable — verified server-side by `POST /api/signin`, which returns a session token plus the person's own record (`me`). **Self-registration (adding a brand-new teacher/leader) is now admin-only** — the "Add yourself" link shows only under admin override, since first-time creation needs a privileged token that anonymous visitors no longer have; Tom adds new people via admin override (PIN). No separate accounts, no passwords to manage, no email confirmations.

### Teacher Scheduling Tool (restructured July 2026)

- Sept–June calendar grid; summer shaded out; no-meeting Sundays diagonally striped.
- **Teacher view** (2 tabs): **My Availability** (click each Sunday to cycle Available/Tentative/Unavailable/blank) and **Incoming Requests** (accept/decline).
- **Leader view**: **Teacher Availability grid** (rows = teachers, columns = Sundays, green/gold/red/blue booked), **New Request** form (pick teacher, course filtered to their courses, Sundays, message), **My Requests** (track pending/accepted/declined).
- **My Courses** editing → now in the top-level **Courses** tab; **My Profile** → now on the **Teachers** tab. Course browsing → the **Courses** tab catalog, which also supports course-first requests (`requestCourseFromCatalog()`).

Architecture details in memory: `project_scheduling_tool.md`.

### Class Feedback Tool

- Pre-built templates → fill survey title + duration (1, 2, 3, 4, 6, 8, 10, or 12 weeks).
- System returns a public link + a **5-digit code** (e.g. `abfresources.com/12345`) that drops cleanly into a QR code to display in class.
- Public form — no login required to fill out.
- **My Surveys** dashboard shows summary view (aggregated patterns) + individual responses.
- Question types include short text, long text, scale ratings, **multi-select**, and **plus/minus**.

Architecture details in memory: `project_feedback_tab.md`.

---

## Recent changes (November 2026)

**2026-11-30 (WBF) - WBF Fall 2026 Psalms surveys for Linsey Smoker; section / matrix / showIf question types.** Commits `0ac531c` engine, `2b3e2ef` worker, `436152e` pages, `78faad2` docs. Follow-up `cd4ec47` (no teacher line, per-class paper QR, Large print label). **Pushed and deployed 2026-11-30:** email worker version `fed75127-3051-4856-bdaa-6b6358a06059`, site version `370977a7-7c25-444a-b0f3-3b22234c927a` (staged from `git archive HEAD`). Live-verified: all six short URLs 200, table-leader section hides/shows, one Yes and one No test submission stored correctly (hidden answers absent) and then deleted, `/wbfresults` rejects a wrong password and shows results with the right one. Full notes in `feedback/README.md` ("WBF Fall 2026 Psalms surveys" and "Conditional questions").

- **Forms:** WBF Collective slug `53399` (form `reco1u2LjJF3Du3gU`), Study the Word slug `29218` (form `rec5cxS2lAq1y2KPO`). Templates and Linsey's Teacher record are Active=false, so Linsey isn't in any picker and the templates aren't in Browse Templates. The forms are listed in `FB_GROUP_FORMS` (index.html): left out of Open Surveys, no teacher line online or on paper, and their paper QR/URL is the per-class short link (follow-up, same day). `Closes At` is blank on purpose, so no AI report auto-sends.
- **Engine (generic):** `section` (heading only), `matrix` (rows x columns, stored `{row: column}`), and `showIf {q, equals}`. Hidden questions are disabled, not required, cleared when the answer flips, and never submitted. Paper prints "Table leaders only: answer this section only if you answered Yes to question 1." Templates with a matrix print single column. Existing templates render and print unchanged.
- **Links:** `/wbf` chooser plus `/wbf/collective`, `/wbf/studytheword`, `/53399`, `/29218` stub folders (no `_redirects` rules needed).
- **Results:** `/wbfresults` (password page) calls the new worker route `POST /api/survey/fbresults {group:'wbf', password}` (`FB_RESULTS_GROUPS` in api.js; secret `WBF_RESULTS_PASSWORD`; admin token also works). Flow D emails for these forms link to `/wbfresults`.
- **Deliverables (outside the repo, `~/Projects/abfresources-audit/wbf/`):** compact (2 pages) and large print (4 pages) PDFs per class, QR PNG (1600px) and SVG for `/wbf`, `/wbf/collective`, `/wbf/studytheword`, and a one-page flyer. Every QR decoded to its exact URL.

**2026-11-30 (latest) - Global Partner Visit requests get their own email wording.** Email worker only. `requestKind()` in `worker/src/index.js` detects a GPV request (Teacher email `a.garver@lefc.net`, Teacher named `LEFC Mobilization`, or course/class name starting "Global Partner Visit") and every scheduling flow (A, A co-leader FYI, B, E, auto close, F) uses that wording: e.g. `Global Partner Visit request: Koinonia, Dec 6, 2026 (from Scott Galen)`, "asked you to schedule a Global Partner Visit in Koinonia". Regular teaching emails are unchanged byte for byte; `/run/fyi-copy` is unchanged. Table of subjects and checks (`node worker/test/gpv-wording.test.mjs`) in `worker/README.md` ("Global Partner Visit wording"). If the Mobilization address changes, update `GPV_TEACHER_EMAILS` too. Commit `31793d9`, deployed worker version `47d15ab5-82b3-4506-8150-338678d972e2`.

**2026-11-30 (later) - One-shot FYI copies to Bob Travis: `POST /run/fyi-copy` on the email worker.** Replaces the dropped summary FYI (the `worker/tmp/` draft and script are marked superseded and the script is disabled). Bob gets copies of the latest email Allie got for REQ-MVY8V8QV (Nov 12 reminder), REQ-MWS0JV8T (Nov 28 reminder) and REQ-MWWGP8ME (Nov 25 new request), re-rendered with the real templates, subject `FYI: <original>`, a top line naming the original date, and **all links stripped**. To Bob only, BCC daly@lefc.net. `dry=1` previews; a real send stamps KV `fyi-copy:<Request ID>` and never sends twice. Needs `x-trigger-auth`. **Not sent yet; send only when Tom says so.** Details and curl commands in `worker/README.md` ("FYI copies to Bob Travis").

**2026-11-30 - Bob Travis is CC'd on every email to Allie (watcher CCs); dry runs no longer stamp.** Email worker only. Full details in `worker/README.md` ("Watcher CCs"). Commit `a04bebb`, deployed worker version `750302a6-c7af-4b61-8b42-f87c30e89e58`. Allie's address was not checked against Airtable (it needs a signed-in or admin read); it matches the site's `MINISTRY_ACCOUNTS`. Confirm on the first live tick: `wrangler tail -c wrangler.toml` should show a `WATCHER cc:` line.

- **Rule:** every scheduling email or reminder with Allie Garver (a.garver@lefc.net, the `LEFC Mobilization` Teacher record, Global Partner Visits) on the **To** line also goes to Bob Travis (btravis@lefc.net, her boss) as a **visible CC**. Emails not addressed to Allie never CC Bob. If Allie is only BCC'd, Bob is not added (a visible CC would reveal her) and the worker logs `WATCHER skip:`.
- **Config:** `WATCHER_CCS` JSON in `worker/wrangler.toml` `[vars]`, keyed by To address. Applied inside `sendgridSend` / `sendgridSendMulti` via `planRecipients`, so every flow (A, B, E, E-close, F, and any future one) gets it. Dedupe order To, then CC, then BCC. `sendgridSend` now takes an optional `cc`.
- **Keep in sync:** the `WATCHER_CCS` key must match Allie's `Teachers.Email` in Airtable. If the Mobilization coordinator or address changes, update `WATCHER_CCS`, `MINISTRY_DISPLAY` (worker), `MINISTRY_ACCOUNTS` and the Home `.hc-visitlist` (index.html) together.
- **Dry runs write nothing now.** Flows A, B, D and E used to stamp `Created Email Sent At` / `Last Status Emailed` / `Reminder Sent At` / `Email Sent At` even in dry mode, which meant a `POST /run?dry=1` silently ate the real email. Dry-run log lines for A, B, D, E, E-close and F now include `cc`.

**2026-11-24 - Optional closing question on all three feedback templates.** `q_anything_else` ("Anything else you'd like your teacher to know?", long_text, optional) is now the last question after `q_overall` in `feedback/templates_export.json`: Standard 10, Topical 11, Series 17. Forms render from the live template, so open forms (e.g. Mosaic `77467`) show it once Airtable is updated; no responses are touched. **Airtable is updated by running `python3 feedback/seed_templates.py --dry-run`, then without the flag, which prompts for the admin PIN** (new proxy mode; no PAT needed locally). No site or email worker deploy needed: the report already passes every write-in to the model.

**2026-11-23 (later) - End-of-survey AI feedback report (flow G) in the email worker.** Tom approved. Committed, **not yet deployed**, and the `ANTHROPIC_API_KEY` secret is not set yet. Full details in `worker/README.md` ("End-of-survey AI feedback report").

- **What:** when a Feedback Form closes, `abf-email-worker` asks Claude (`claude-sonnet-5-5`, `anthropic-version 2026-10-21`, effort medium) for a pastoral synthesis and emails it from `noreply@abfresources.com` via Brevo to the form's teachers, visible CC daly@lefc.net.
- **Recipients (revised 2026-11-24, Tom's call):** To = only the Teachers linked on the form's `Teacher` field (`resolveReportRecipients`), deduped by email (`sameEmail`), teachers with no email skipped. Class ABF Leaders are no longer included. For 11403 that is Josh and Dan Bailey, greeting "Hi Joshua and Dan,". daly@lefc.net (`BCC_EMAIL`) rides as a **visible CC** (Brevo `cc`, via the new opt-in `extraCcs` on `sendgridSendMulti`), not BCC, and is skipped if already on To. Other email flows keep their BCC behavior. Dry-run JSON keys: `recipients` (teachers), `to` (teacher emails), `cc` (`["daly@lefc.net"]`), no `bcc`; `wouldSend` is true iff `to` is non-empty. Also returns `skippedNoEmail` and `reportFields`.
- **End-of-survey report process (how the next survey auto-sends):** the cron is still `*/5`, but flow G runs on the first tick of each UTC hour. It sends for any Feedback Form whose `Closes At` (full UTC timestamp) has passed and is strictly after `REPORT_AUTO_SEND_CUTOFF` (`2026-11-23T22:00:00.000Z`), that is not a question-box form, has at least one real response, and has a blank `Report Sent At` (lock, retries and KV fallback as below). Recipients: every Teacher linked on the form, CC daly@lefc.net. **A new survey needs:** a `Closes At` after the cutoff, at least one linked Teacher with an email, and at least one real response. Question-box forms never auto-send. **Next automatic one:** Andrew Huber, Mosaic 2026 Ecclesiastes, slug `77467`, closes Dec 12, 2026, 6:21 PM America/New_York (requires the worker deployed with `ANTHROPIC_API_KEY` set first). Full process in `worker/README.md`.
- **When:** first cron tick of each UTC hour, max 2 forms per tick. Auto-send only if `Closes At` has passed AND is after **`REPORT_AUTO_SEND_CUTOFF = 2026-11-23T22:00:00.000Z`** (5 PM ET). Earlier surveys (11403 Josh Bailey, 30334, 25125, 64270) never auto-send; forms with no `Closes At` and question-box forms never do either. `POST /run` does not touch reports.
- **Anonymous by construction:** names/emails never reach the model; the score table is computed in the worker; the model writes the narrative only, and the worker strips scripts, SVG, images, handlers and em dashes.
- **New Feedback Forms columns** (auto-created via the Metadata API if the PAT allows, else add by hand): `Report Sent At`, `Report Started At` (lock), `Report Attempt Count`, `Report Last Error`, `aiReportHtml`. State is mirrored to KV `report:<formRecordId>` so a missing column can't double-send.
- **Lock/retry:** stamp `Report Started At` + bump attempts before calling Claude; skip locks under 15 min; failures write `Report Last Error` and retry hourly up to 5 attempts; `Report Sent At` only after Brevo accepts.
- **Manual:** `POST https://abf-email-worker.tdaly678.workers.dev/run/report?slug=<slug>&dry=1` with header `x-trigger-auth: <MANUAL_TRIGGER_AUTH>` previews: returns the HTML and token usage, sends nothing, stamps nothing, and works even while the survey is still open. Drop `dry=1` to send for real and stamp `Report Sent At` / KV (closed surveys only; bypasses the cutoff and cap; `resend=1` to send again). That is how Josh's 11403 report goes out on purpose.
- **Tracking columns may still be missing:** if the Metadata API returns 403 they can't be auto-created; KV prevents a double send until they're added by hand.
- **Compact visual layout (2026-11-24):** after the 11403 dry run Tom asked for visuals over numbers and at most 2 printed letter pages. The worker now draws a steel banner, dark stat chips, one bar + colored chip + rating spread per question, pace/attendance stacked bars, and less/about right/more bars (dropped past a 20-row budget). The model writes 180 to 280 words of bullets and 3 or 4 short quotes. Email-safe tables only, no SVG. Details in `worker/README.md`.
- **Before deploy:** `cd worker && npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.toml`, then deploy with `-c wrangler.toml`. Preview 11403 with `dry=1` first.

**2026-11-23 - New-request emails: co-leaders get their own FYI; ministry greetings.** Prompted by Nick Desiato reading a BCC copy of Scott Galen's Koinonia request to LEFC Mobilization ("Hi LEFC Mobilization, Scott Galen just asked you to teach...") as a request sent to him. Email worker only (`worker/src/index.js`, Flow A).

- **Co-leaders are no longer BCC'd on the teacher's email.** Each other active leader of the class gets a separate `buildCoLeaderFyiEmail`: FYI banner, "You're getting this because you lead X. No action needed.", plus Sent to / Sent by rows. Recipients come from `getClassLeaders` (deduped by email, case-insensitive) minus the teacher and the requesting leader. An FYI send failure is logged and does not block the `Created Email Sent At` stamp, so the teacher never gets a second copy. The admin BCC (`BCC_EMAIL`) still rides on every send.
- **Ministry greetings:** `MINISTRY_DISPLAY` maps Teacher Name to greeting text (LEFC Mobilization → "Global Partner Visits team", LEFC Elders → "Elders"). Keyed by name, same as `MINISTRY_ACCOUNTS` in index.html; keep the two in sync. Since 2026-11-30 the worker's `WATCHER_CCS` (Allie's address → Bob Travis) is a third thing to keep in sync with the Mobilization account.
- **Reply-To the note's author (follow-up, same day, from Ben Spead's feedback).** When a request email quotes a person's own words, Reply-To is set to that person and the body says "Reply to this email to respond to X directly." This covers the teacher's new-request email and the co-leader FYI when the leader left a message, a Flow B response when the teacher wrote a note, and the counter-resolved and withdrawn emails when the leader added a note. From is still `noreply@abfresources.com`. With no note, or no email on record, Reply-To stays the sender as before and the line is left out. Reminders, auto-close, the upcoming-class heads-up, feedback, and Rock emails are unchanged. Helpers: `personReplyTo` / `replyLine`; `sendgridSend` takes an optional `replyTo`.
- Subject now `Teaching request: <Class>, <dates> (from <Leader>)`; the message block is omitted when blank (no more "(no message)"). Flow B (responses) still BCCs co-leaders unchanged.
- **Deploy the email worker with an explicit config:** `cd worker && npx --yes wrangler@latest deploy -c wrangler.toml`. Since the root `wrangler.jsonc` landed (2026-11-15), wrangler 4.166 run bare in `worker/` resolves the *site* config and fails on the missing `public/` dir. The email worker is `abf-email-worker` (also serves `/api/*`); the site worker `abfresources` is static assets only.

**2026-11-03 — Equipped Training: "Understanding Structure" published.** First session of the Equipped Training series (Lincoln Fitch of DiscipleMakers, recorded 2026-11-02, Vimeo `1243014222`). Not yet deployed.

- **Training Videos:** new `#training-equipped` section placed **first** in the LEFC|U Training Videos pane (above Scheduling Tool Tutorials), badge "Leaders & Teachers". Its card is now a **compact pointer** (steel `.video-thumb-link` thumbnail, no embed) that opens the session page, plus a packet link. Future sessions go in as more `.video-card`s in that grid.
- **Home carousel:** new **slide 1** (steel), "Equipped Training: Understanding Structure," eyebrow "New on LEFC|U"; CTAs → `showTab('structure')` (the session page) and the packet PDF. The carousel is now **5 slides**; all `aria-label`s renumbered "N of 5". Slides 1 and 3 are both steel. Retire or replace this slide once the next session posts.
- **The PDF is public.** The front-page gate has been off since 2026-08-03, so anyone with the URL can download the packet.
- **Dedicated page: `/lefcu/structure`** (aliases `/structure`, `/structure/`, `/lefcu/structure/` 301 to it). Reworked later 2026-11-03 at Tom's request from a scroll into Training Videos to its own pane, **`#tab-structure`** (CSS block `/* ─── Equipped Training session page ─── */`, classes `.eq-*`): steel hero with eyebrow / title / meta / blurb, large Vimeo embed, cream `.eq-packet` download panel, back button and footer link to `/lefcu/training`. `showTab('structure')` activates the pane and keeps the LEFC|U nav button lit; title "Understanding Structure | ABF Resources". `scrollToEquipped()` is gone. The next session should get its own pane + route the same way (or generalize this one into a data-driven session page once there are two).
- **All packet links are root-absolute** (`/Equipped_Training_…pdf`). There's no `<base>` tag, so a relative href breaks on any `/lefcu/*` path. (Pre-existing relative links in the course detail pane, e.g. Joshua `slides/…`, have the same problem on `/lefcu/joshua`.)
- **⚠️ Vimeo `1243014222` returned 404 on 2026-11-03** (player and oEmbed, even with the abfresources referer), so the embed shows "This video does not exist." Likely unlisted: the embed needs the `?h=<hash>` from Vimeo's share/embed code, or the video's privacy needs changing. Fix in both `#tab-structure` and anywhere else it's embedded.

**2026-11-02 — Ben Spead (Branches) batch: sorted teachers, click-to-request grid, June electives Sunday closed, Christian Ambition class videos, leader Withdraw.** Committed, **not yet deployed** (deploy the worker before the site; see the deploy note below).

- **Teachers sort A to Z by first then last name** in the New Request dropdown and the leader Availability grid rows (`DataStore.listTeachersSorted()` / `compareTeacherNames`). Airtable returns create order.
- **Click a grid cell to start a request.** Signed-in leaders only; upcoming, unbooked, in-session cells get `.cell-requestable` (pointer, outline, tooltip). The grid's service must match the leader's class service or it toasts. Shared helper `prefillNewRequest({teacherId, courseId, sundayIds, scrollToPicker})` replaces the old 80 ms `setTimeout` in `requestCourseFromCatalog`; it waits (rAF, 3 s cap) for the teacher option to exist.
- **First Sunday in June (Sunday after Memorial Day) is closed in code.** `_mapSunday` forces `inSession=false` for `electivesStartSundayIso(y)` (2027-06-06, 2028-06-04) and supplies a note, as a belt-and-braces guard. Both are now unchecked in Airtable too (2026-11-02) with Notes "LEFC|U summer electives begin". Key Dates card and picker help mention it.
- **Class Videos uses the Online Studies look** (reworked later 2026-11-02 at Tom's request). Each `CLASS_VIDEO_SERIES` entry renders as a `.course-card` on the Class Videos subsection (tags: the class name from `tag` (e.g. "Branches") in the ministry slot where Joshua shows WBF, then `term` e.g. "Fall 2026" + session count; deliberately **no LEFC|U tag**; the detail header shows the same `tag`), and opens in the shared `#tab-course-detail` pane via `showClassSeries(slug)`, one `.course-video-card` per session ("Week N", oldest = Week 1, plus `min` running time and date; a `title` field overrides Week N). The back button is `courseDetailBack()`, which returns to whichever list opened the pane. The old `.cv-filter` dropdown / `.video-grid` renderer and its CSS are gone. URL `/lefcu/class-videos?series=<slug>` opens the detail view directly; `/lefcu/class-videos` is the card list; old `?abf=branches` and `/?tab=courses&lefcu=class-videos&abf=branches` links land on the detail view and normalize. The YouTube uploads all share the title "Christian Ambition [date]", so there are no per-lesson titles to pull. List a playlist with `uvx yt-dlp --flat-playlist --print "%(id)s %(title)s %(duration)s" <url>`.
- **Leader Withdraw on Pending requests** (`#lwd-modal`, `DataStore.leaderWithdrawRequest`). Status `Withdrawn` (not Declined), optional note appended to Leader Message behind `[Withdrawn]` (`WITHDRAW_NOTE_MARK`, mirrored by `extractWithdrawNote` in the worker). `Responded At` is not touched. Accepted requests cannot be withdrawn (out of scope). Needs a `Withdrawn` option on Requests.Status in Airtable (added 2026-11-02); without it the PATCH fails with "Airtable 422" and the UI says so.
- **Proxy state guards** (api.js `requests` case): a teacher PATCH on a Withdrawn request returns 409; a leader can only set Withdrawn when the current status is Pending (409 otherwise). The front end handles 409 by toasting, reloading the cache and re-rendering (`handleStaleRequest`). This is the first piece of the long-open "proxy state transition rules" item; a leader can still PATCH other statuses on their own request.
- **Email worker:** Flow A skips `Status='Withdrawn'`; Flow B emails the **teacher** (`buildWithdrawnEmail`, BCC the other class leaders) on Withdrawn, or stays silent and just stamps `Last Status Emailed` when the teacher was never sent the original request.

## Recent changes (October 2026)

**2026-10-21 (later) — Accept/Decline modal, batched bulk set, worker retry + bootstrap cache.** Second batch from the Oct 15 review. Commit `709c681`; site version `e708f17c-1c86-4e60-aea6-540dc9836843`, worker version `f4043979-8028-4fd1-b8d5-94bbe6d397d3`.

- **Auto close is proven.** The worker closed REQ-MS7P8SCE at 07:00 ET on 2026-10-21 (Status Declined, `[Auto closed]` note, `Last Status Emailed` set in the same write so flow B stayed quiet). First real run of that path.
- **Teacher Accept/Decline → `#tresp-modal`** (`openTeacherRespondModal` / `submitTeacherResponse`). `prompt()` is gone from the response flow; Cancel sends nothing. `overlappingAcceptedSundays(r)` lists Sundays the teacher has already accepted for another class at the same service and the modal shows a "Heads up" notice; it is a warning, not a block (Tom may want to make it a block later).
- **Bulk set writes in Airtable batches of 10.** `Airtable.batchCreateAvailability / batchUpdateAvailability / batchDeleteAvailability`; `bulkSetAvailability` plans creates/updates/deletes first (cells already at the target status are skipped, duplicate rows swept into deletes), writes in order delete → update → create, and logs **one** Change Log row (`Action: update`, since the proxy does not typecast and the Action options are unknown). A season bulk set is now ~8 proxy calls, not ~144. `batchUpdateAvailability` overlays status onto the cached row rather than replacing it, because a response with partial fields would otherwise blank the Teacher/Sunday links.
- **Proxy batch ACL for `availability` only** (`batchRecordIds`, `ownsAll`, `BATCH_MAX = 10` in api.js): POST `{records[]}` where every record links Teacher to the caller; PATCH `{records[]}` / DELETE `?records[]=` where every id is owned (one `filterByFormula=OR(RECORD_ID()=…)` list, not a GET per record). Non batch requests fall through to the old rules; leaders, gate tokens and anonymous callers get 403/401 on batch form. Admin bypasses as before.
- **`at()` retries Airtable 429** up to 3 times (400/1200/2500 ms) and returns a 429 "Airtable is busy" to the client instead of a 502 if it never clears.
- **Anonymous `/api/bootstrap` is cached in KV** (`boot:anon:v1`, 60 s, the RATE namespace) and dropped on any non GET through `/api/proxy`. Signed in callers always read live. Header `x-abf-cache: hit | miss | bypass`. Measured: miss ≈ 2.0 s, hit ≈ 0.3 s. Edits made directly in Airtable or by the cron can be up to 60 s stale for anonymous visitors; that's the accepted trade.
- **Tested after shipping, on the live site:** 21 worker unit checks (batch ACL, retry, cache) + 22 Playwright steps with routed writes + a **15 step live write test with a throwaway teacher** (`ZZ Test Teacher`, created and deleted via admin proxy along with its 4 Change Log rows): bulk Tentative → 72 rows in ≤9 calls, bulk Available → 72 PATCHes in ≤8 calls, triple tap → one change, Clear → 0 rows in ≤8 DELETE calls, batch PATCH/POST on Jeff Travis's rows → 403, Jeff untouched, data back to 22 teachers / 893 rows / 0 duplicate keys. Test scripts live in the session scratchpad, not the repo; the pattern is in project memory `project_scheduling_review_2026-10-15.md`.
- **Still open:** proxy state transition rules (a leader can PATCH Status on their own request); cache never refreshes during a page view; `generateSundays()` dead seed code; the overlap notice is a warning only.

**2026-10-21 — Review fixes: double tap guard, duplicate row healing, booked dates in the picker, season dividers.** Came out of a review of the scheduling feature on 2026-10-15 (full findings in project memory `project_scheduling_review_2026-10-15.md`).

- **Email worker finally deployed.** The 2026-09-24 auto close edit to `worker/src/index.js` (`REMINDER_MAX = 4`, `closeStaleRequest`, close once the earliest requested Sunday passes) had never been committed or deployed; the last worker deploy was Aug 19. Committed as `1868c79`, deployed version `c871a57d-45d5-48f9-b346-1d7d885f286d`. REQ-MS7P8SCE (Pending since July) should close on the first 7am ET tick after this.
- **`cycleAvailability` has an in flight guard.** `_availPending` (a Set keyed teacher|sunday|service, plus the literal `'bulk'`) ignores a second tap on a cell until the first save returns, and bulk set refuses to start while any single save is pending. Live data had Jeff Travis with **three rows per service for 2026-12-13** from exactly this race. The `.svc-row.pending` class is the visual only; the Set is the guard.
- **`DataStore.setAvailability` heals duplicates.** It now takes every row for the key, keeps the first, and deletes the rest on the way through. The four live duplicates were also removed by hand via the admin proxy (893 rows, zero duplicate keys, verified 2026-10-21).
- **Availability save errors distinguish 401/403 ("Signed out") and 429 ("Slow down") from a network blip.** The other scheduling writes (bulk set, submitNewRequest, respondRequest) still show the generic message.
- **The leader New Request picker locks booked Sundays** (`.booked-lock`, reused from the visit picker): an Accepted request for that teacher at the leader's service, any class. Clicking one toasts; `submitNewRequest` re checks via `_pickBooked` in case the form went stale. Before this a leader could request a date the teacher had already said yes to elsewhere.
- **Season dividers in all three pickers** (New Request, counter modal, visit dates): `appendSeasonDivider()` drops a full width `.pick-season` row ("2027/28 season") at each season change. Only rendered when more than one season is on file. Without it JUN 6 ran straight into SEP 12 with no year anywhere.
- Deployed 2026-10-21, site version `c2f91455-f5be-47ac-96e1-4c5ec342ecad`; commits `0addd73`, `9f9c1b7`.
- **Still open from the review**, roughly in order: Accept/Decline still use `prompt()` and Cancel still submits; no conflict check when a teacher accepts; bulk set is ~144 proxy calls (write + Change Log each) against the 240/600s throttle, so two bulk actions in ten minutes fail partway; the proxy has no state transition rules (a leader can PATCH Status on their own request); bootstrap refetches ten tables per page load with no cache and no Airtable 429 retry; the cache never refreshes during a page view; `generateSundays()` is dead seed code with 2026 dates baked in.

**2026-10-15 — The scheduling calendar now holds two seasons, and the UI scopes by ABF year.** The `Sundays` table went from 40 records to **80**: the 2027/28 season (2027-09-05 → 2028-06-04, Fall 2027 / Winter 2028 / Spring 2028, 17/9/14) was created via the admin proxy. It is a structural mirror of 2026/27 — same counts, same shape.

- **The LEFC calendar rule, now encoded.** Tom's framing: the ABF year is anchored to the federal holidays, not to month boundaries. It **opens on the Sunday before Labor Day** (Family Worship, no class — ABFs resume the Sunday after) and **closes on the Sunday after Memorial Day**, which is the first summer-elective Sunday. `laborDaySundayIso(y)` / `seasonStartYear(iso)` in index.html implement exactly that, and the derivation was checked against 2026/27 before anything was written — it reproduces all four no-class dates. **Don't "simplify" it to a Sept 1 cutoff:** in 2025, 2031 and 2036 the Labor Day Sunday falls in August and a month cutoff puts those Sundays in the wrong season.
- **Season naming** is by starting calendar year; the label is `2026/27` with a slash, deliberately not a dash.
- **Season selector** on My Availability and the leader Availability Grid, sharing one `_schedSeason` and defaulting to the season containing today (falling back to the latest on file, so the page is never blank over the summer). The row hides itself when only one season exists. IDs: `t-avail-season` / `l-grid-season`, each with a matching `…-row` wrapper that `renderSeasonSelectors()` shows or hides.
- **`bulkSetAvailability` is season-scoped.** This was the sharp edge: unscoped, "All Available" would have written 72 in-session Sundays × 2 services in one pass, well into the proxy's 240-writes/600s throttle. The confirm dialog now names the season.
- **The New Request and counter-proposal pickers are future-only** (`futureSundaysInSession()`), spanning every season so a leader can still book next fall. This also fixes a pre-existing issue — both previously listed every Sunday in the year including ones already past. In `openCounterModal` the `sunMap` lookup deliberately still reads **all** Sundays, because the "what was asked for" pills can point at dates that have since passed; only the picker grid is filtered.
- `renderCourseVisitPicker` was left alone on purpose — it already dims past Sundays while keeping them removable (see the 2026-08-31 notes).
- **Adding the next year is now a data-only job.** Drop the Sundays into Airtable and the selector picks them up; no code change. Deployed 2026-10-15, version `73b2ca84-7ea7-4135-af15-8ae222a160cc`; commit `b9a7f4f`.

**2026-10-15 — Carousel slide 1 is now Special Visits; the invite challenge runs all fall.** Tom's call: the September framing had outlived itself. Two slides changed, nothing else in the rotation moved (still 4 slides, same order and accent colors).

- **Slide 1 (gold) is no longer the Sept 13 kickoff.** The "ABFs Are Back. September 13." copy and the **`.hc-medallion` SEP 13 date block are gone from the markup** — the medallion CSS is left in place but is now unused, same treatment as `.construction-card`. The slide is now "Host an Elder or *Global Partner*," eyebrow "Now Booking — Open Sundays This Year," CTAs → `showTab('mobilization')` (Special Visits) and `showTab('scheduling')`. The right column is a new **`.hc-visitlist`** inside the standard `.hc-steps` card: one row per visit type with blurb and coordinator (Allison Garver / a.garver@lefc.net; Tyler Ranck / elders@lefc.net). **Those two names and addresses are duplicated from `MINISTRY_ACCOUNTS` in index.html** — if a coordinator changes there, change it here too.
- **Slide 3 widened from September to the whole fall.** Now "The Fall *Invite Challenge*," eyebrow "All Fall Long," with a fifth bullet ("Keep at it every Sunday through the fall"). **Tom's own wording is still load-bearing here** — "critical transition time in the life of our church body," "easier if they receive an invite," "the joy of knowing and being known," and the two-part ask — all preserved verbatim; only the time-boxing changed. Don't re-tighten those lines. The 2026-09-03 note below still applies: this slide is his voice, not ours.
- **New Quick Access card** for Special Visits (olive, `showTab('mobilization')`), placed second after Take Attendance.
- Slide 1 is shorter than slide 2, so the desktop flex track leaves some vertical slack above its copy. That's the documented height behavior, and it's less slack than the old medallion slide had.
- Deployed 2026-10-15, version `c4bfd2ce-41a0-472f-8780-b8fde0377905`; commit `6b62f7e`.
- **Still open:** the Key Dates tab keeps its Sep 13 "ABFs Resume — Fall 2026" entry (it's a calendar record, deliberately left). The two "Updated September 2026" attendance notes are also still live — per the 2026-09-23 note they were meant to be retired after a few weeks, and that's now due.

## Recent changes (September 2026)

**2026-09-23 - Attendance instructions PDF replaced (Sept 2026 revision).** `ABF-Attendance-Instructions.pdf` at the repo root was swapped for Tom's updated version (source: `~/Downloads/ABF_Attendance_Instructions.pdf`, dated Sept 15). It grows from 6 pages to 7: the new page 4, **"Adding Visitors and New Attenders,"** covers the `...` menu next to Take Attendance, the Group Leader Toolbox, and the pre-filled add-person form. All other text is unchanged; the screenshots are larger and cleaner (621 KB to 2.4 MB). The home page flags the change in two places, both new and both small: a `.hc-updated` line under the attendance carousel slide's buttons, and a `.hnc-updated` line on the Take Attendance Quick Access card. Both read "Updated September 2026." Retire those two notes once leaders have had a few weeks with the new version.

**2026-09-03 — Tutorials moved out of Online Studies into Training Videos.** The scheduling walkthroughs are no longer a "course." The Tutorials card is gone from LEFC|U → Online Studies, and the `tutorials` entry was removed from `courses{}`, `COURSE_ROUTES`, `COURSE_TITLES` and the `#course-videos-tutorials` detail grid. The two Vimeo embeds (`1188153596` leaders / `1188153632` teachers) now live **only** in the "Scheduling Tool Tutorials" block under Training Videos, which was moved to the **top** of that section since the other three blocks are still placeholders. New: **LEFC|U inner-section deep links** — `/lefcu/training` and `/lefcu/articles` open the tab on that subsection (piggybacking the existing `showTab('training'|'articles')` legacy-id mapping via `PATH_TO_TAB`); the subnav buttons still don't push URLs, so these are for emailed/shared links only. `/tutorials`, `/tutorials/` and `/lefcu/tutorials` all 301 to `/lefcu/training`. Verified locally (deep link opens Training Videos with the URL intact, no console errors).

**2026-09-03 — Home page rebuilt around a rotating Key Announcements banner.** The old `.welcome-banner` + stacked construction/map cards were replaced by a single hero carousel (`#home-hero`, `.hero-carousel`) with **four slides**, left-to-right:

1. **Fall kickoff** (gold) — "ABFs Are Back. September 13." with a SEP 13 date medallion; CTAs → ABF Classes, Key Dates. *(Superseded 2026-10-15 — this slide is now Special Visits; see the October section above.)*
2. **Attendance** (steel) — the new push: "You Know Your People. Attendance as a Way to Serve." Plus a 3-step "on your phone" card. CTAs → `ABF-Attendance-Instructions.pdf` and `https://rock.lefc.net/volunteerportal`. **Copy tone is load-bearing here and was iterated with Tom on 2026-09-03 — don't undo it.** Earlier drafts claimed attendance is "how we notice people" and that every name checked is "a person we won't lose"; Tom's correction: *we notice people by saying hello and connecting personally, and attendance isn't the primary way we keep from losing people — but it does help us understand how they're connected.* So the slide claims **understanding and whole-church coordination only** — never noticing, retention, or pastoral care. A bullet about spotting someone who's been missing was written, softened, and then cut for exactly this reason. Frame it as coordination between ministries, not visibility into individuals.
3. **September Outreach Challenge** (terra) — built from Tom's own message to ABF leaders, so the wording is largely his: "critical transition time in the life of our church body," "easier if they receive an invite," "the joy of knowing and being known," and his closing ask, "Would you extend this challenge to your class?" The card carries the two-part challenge he wants leaders to hand their classes: **introduce yourself to one new face, and extend an invitation to join your ABF.** ~~Retire or reword this slide after September.~~ *Done 2026-10-15 — widened to "The Fall Invite Challenge" rather than retired; his wording above is still the copy. See the October section.*
4. **New spaces** (olive) — the July construction card folded in as a celebration slide ("The D-Wing Is Open."). Tom's call: fold in rather than retire. **The `photos/construction/*` collage was removed the same day** — those were shot mid-build in July and the finished rooms look much better, so showing them undersells the space. The right column is now a plain "In the D-Wing" room card. `.hc-thumbs` CSS is still in place: when there are photos of the *finished* rooms, a `.hc-thumbs` block drops straight back in (see the HTML comment on the slide). Don't re-add the July construction shots.

Mechanics worth knowing before editing:
- Markup lives at the top of `#tab-home`; CSS is the `/* ─── Home hero carousel ─── */` block; JS is a **standalone `<script>` just before `</body>`**, deliberately *outside* the main portal bootstrap (that whole block sits inside an `else` for non-public-feedback mode) so the banner can't be broken by portal init.
- **Auto-advance 7s**, and it stops permanently for that page view once the visitor touches a control (`hold()`), plus pauses on hover / focus / hidden tab, and honors `prefers-reduced-motion`. Arrows + dots + swipe + ←/→ keys.
- Slide accent colors come from per-slide `--accent` / `--accent-lt` custom properties (`.terra`, `.steel`, `.olive`; gold is the default). Slide 1 also carries `.gold-btn-dark` because white-on-gold buttons fail contrast.
- **Height strategy is deliberate:** on desktop the flex track stretches every slide to the tallest one so the banner never jumps; below 860px the slides stack and vary too much, so `fit()` measures the active slide and sets `.hc-viewport` height (with a CSS transition). If you add a slide, keep its desktop height in the same ballpark or slide 1 grows a dead-space gap.
- `.hc-steps ol li` rules are scoped to `ol` on purpose — slide 3 puts a `<ul class="hc-points">` in the same box, and unscoped `.hc-steps li::before` would overwrite the bullets with counters.
- **Attendance PDF** is `ABF-Attendance-Instructions.pdf` at the repo root (source: Tom's `ABF_Attendance_Instructions.pdf`, Rock mobile app + Volunteer Portal walkthrough). Linked from the carousel slide *and* a new **Take Attendance** Quick Access card (`.home-nav-card.no-click` + `.hnc-btn`), which also deep-links the Volunteer Portal.
- The `.construction-card` / `.construction-gallery` and `.welcome-banner` CSS is now unused but left in place.

## Recent changes (August 2026)

**2026-08-10 (later) — Philippians ↔ Faith Builders.** Philippians A3 → **A6**, Faith Builders A6 → **A3**; Agape stays in A3 (Tom's call — a 2nd-service class doesn't have to follow the 1st-service class out of a room). Reason: Faith Builders needed the larger room. **Measured room areas** (net, from the facility map): A3 636, A4 634, A5 637, A6 617, D6 573, D7 600 SF — so A3/A4/A5 are effectively identical and A6 is the only smaller one in that wing, by ~20 SF. Method and the pt-per-foot constants are in the `reference_facility_map_scale` project memory; the short version is that **the two plan sheets are placed at different scales** (page 1 = 1.8790 pt/ft, page 2 = 1.8364 pt/ft, ratio 1291.5/1262.25 read straight off the `cm` transforms in the PDF content stream) and the small storage closets' printed SF are gross, not net, so they're bad calibration targets.

**2026-08-10 — Three-way room swap.** Faith Builders A4 → **A6**, Branches A6 → **D7**, Roots D7 → **A4**. Synago (2nd service) stays in A4, unaffected. Updated in four places: the static ABF Classes cards in `index.html`, the `abfClasses` JS seed array, the Home construction announcement (D7 is now billed as *Branches'* new home, plus the `photos/construction/d7.jpg` caption), and `facility-map.pdf` (+ regenerated `photos/facility-map-thumb.jpg`). Map edit method: the class-name lines are vector text from the July overlay, so this time they were removed with `add_redact_annot` + `apply_redactions(images=PDF_REDACT_IMAGE_NONE)` and redrawn centered on each room's tag — cleaner than stacking another white box, which leaves the old string in the text layer. Room centers: A4 x=343.5, A6 x=429.0, D7 (pg 2) x=399.8; class line is Helvetica 3.85 at baseline y=708.0 (pg 1) / 192.5 (pg 2). **Airtable `ABF Classes.Room` must be changed by hand** — the cloud session can't write to Airtable (PAT is a worker secret), and the ABFs tab reads room from Airtable, not the seed data.

**2026-08-06 — Counter-proposal workflow rebuilt (both sides).** Reported by Jim Dillner: Gary Hoover "counter-proposed" his request and Jim saw a status with nothing behind it and no way to answer. Two real bugs. (1) The teacher's counter-propose flow was two `prompt()` dialogs asking you to type list numbers; dismissing or mistyping saved **Counter-Proposed with zero Sundays and no note** and still flipped the status. It's now a real modal (`#counter-modal`) with a `.sunday-pick` grid — the leader's original dates ringed in gold, the teacher's own Unavailable dates flagged — a live count, and **Send disabled until ≥1 Sunday is picked**. Teachers can also *revise* a counter-proposal they already sent, or decline instead. (2) Leaders got no action buttons at all on a Counter-Proposed request (they only ever rendered for `role==='teacher' && status==='Pending'`), so it was a dead end. Leaders now get **Respond** → `#lresp-modal` → Accept these Sundays / Decline, with an optional reply.

Design notes worth keeping: accepting a counter **copies Counter Sundays into Requested Sundays**, because the availability grid's booked-set reads `Requested Sundays` on Accepted requests — without that the class would never show as booked. The leader's reply is appended to `Leader Message` behind a `[Leader reply]` marker (`LEADER_REPLY_MARK`) and split back out for display, because the worker's `FIELDS.requestByLeader` allowlist has no leader-note field; `Counter Sundays` and `Teacher Response` stay teacher-owned and untouched. **No new Status values** were introduced on purpose — the proxy only sends `typecast:true` on POST, so a PATCH with an unknown select option would fail. Cards on both sides now carry a whose-turn badge (Needs your response / Waiting on X / Confirmed / Closed), and a counter-proposal that arrives empty renders an explicit callout with a mailto to the teacher.

**Email worker — TWO changes, both live** (in `worker/src/index.js`; deployed 2026-08-06, version `8b596712-1106-4b3e-95da-63532c296710`). Deploy recipe, for next time: `cd <repo>/worker && npx --yes wrangler@latest deploy` **from Tom's Mac** — wrangler isn't installed globally, but its OAuth credentials sit in `~/Library/Preferences/.wrangler/config/default.toml`, so `npx` picks them up with no setup. The cloud container can't deploy.

1. *Flow B direction.* It always emailed the *leader* with "{teacher} {status} your teaching request". When a leader resolves a counter-proposal that's backwards — the leader gets mail about their own click and the teacher is never told. `processStatusChanges` now detects `Last Status Emailed === 'Counter-Proposed'` + new status Accepted/Declined as *the leader acted*, and emails the **teacher** via the new `buildCounterResolvedEmail`.
2. *Flow E reminders are now recurring and two-directional* (2026-08-06, Tom's request: "a reminder every 5 days, not just after 5 days"). `Reminder Sent At` changed from a one-shot flag to a **rolling stamp** — the `{Reminder Sent At}=BLANK()` filter is gone, and the next nudge goes 5 days after the last one. It also covers **Counter-Proposed** now, nudging the *leader* (via the new `buildLeaderReminderEmail`) since that's who the request is waiting on. The clock restarts per phase: a counter-proposal measures from `Responded At`, and a stamp left over from the teacher phase is ignored so the leader still gets a full 5 days. Two guards worth knowing: nudging stops once **every** Sunday in question is in the past (no zombie nagging), and the email quotes the counter-proposed dates when there are any, otherwise the original request.

**2026-08-05 — Self-registration re-opened behind a registration password.** Since the 2026-08-03 refactor, creating a NEW teacher/leader record required a privileged token, but the "+ Add yourself" buttons were still shown to everyone — anonymous visitors filled the form and got a misleading "check your connection" error (401 underneath). Now: clicking "Add yourself as a teacher"/"as a leader" (or the sign-in picker's register link) with no credential opens a **registration-password prompt** (`#reg-gate-modal`); the password trades for a gate token via the worker's existing `POST /api/gate`, which is what authorizes creates on the Teachers/ABF Leaders tables. The password is set as `passwordHash` (SHA-256) in the Airtable Settings table — **value intentionally not written here** (this repo is public); it's in project memory and Tom knows it. Save failures with 401/403 now show an honest "registration session expired / re-enter the password" toast (and clear the stale gate token) instead of blaming the connection. Signed-in people and admins skip the prompt entirely.

**2026-08-05 — Resources tab renamed "Video Resources"; Online Studies now first/default.** The nav tab formerly labeled "Resources" (tab id stays `courses`, pane stays `tab-courses`) is now **Video Resources**. Canonical URL is **`/videos`**; `/resources` 301s to it (alias in `_redirects`). Sub-section order is now Online Studies → Training Videos → Articles, and **Online Studies is the default view** (the other two are placeholder content as of 2026-08-05) — the `showTab('courses')` wrapper now calls `showLefcuSection('courses')`. Side effect: the course-detail "← Back" button now correctly returns to Online Studies. Home quick-access card updated to match.

**2026-08-05 — Core Beliefs course added to Online Studies.** Third course (id `corebeliefs`) alongside Tutorials and Joshua: 8 Vimeo sessions from the LEFC Resources account (vimeo.com/lefcresources), uploaded Jun–Aug 2026, teaching through the EFCA Statement of Faith articles. Session order = upload order: Intro (1200820650), The Bible (1202831300), God (1204702208), The Human Condition (1206260704), Jesus Christ (1210286814), The Work of Christ (1212729668), The Holy Spirit (1214394312), The Body of Christ (1215292942). Tags: LEFC|U / Summer 2026 / 8 Sessions; olive card gradient; no slides or Spotify links. If more sessions upload later (SoF has 10 articles), add cards to `#course-videos-corebeliefs` and bump the session count in the card + `courses` object. Tip: the public RSS feed `vimeo.com/lefcresources/videos/rss` lists new uploads without needing dashboard access.

**2026-08-05 (later) — Leaders tab renamed "ABFs".** The nav tab formerly labeled "Leaders" is now **ABFs** (internal tab id stays `leaders`, pane stays `tab-leaders` — only labels/URL changed). Canonical URL is now **`/abfs`**; `/leaders` 301s to it (kept as alias in `_redirects`). Page h2 is "ABFs"; a compact facility-map link (`.map-link-sm`, → `facility-map.pdf`) sits under the page header so people can find their room. Leader cards no longer render "(no email)" — the email line is simply omitted when a leader has none (Tom is fine with this tab being effectively view-only).

**2026-08-05 — Real URLs for every tab (History API routing).** Each top-level tab now has a shareable URL: `/` (Home), `/classes`, `/leaders`, `/key-dates` (alias `/dates` 301s to it), `/resources` (tab id `courses`), `/teachers`, `/courses` (tab id `catalog`), `/scheduling`, `/feedback`. Implementation: a routing wrapper around `window.showTab` (see the "URL Routing" section near the end of index.html's script) pushes `history.pushState` on tab clicks, handles `popstate` for back/forward, opens the right tab on deep-link load, and sets per-tab `document.title`. A new **`_redirects`** file at the repo root makes Cloudflare Pages serve index.html for those paths (200 rewrites) and 301s trailing-slash variants; everything else still falls through to 404.html, which keeps handling the `/12345` feedback short codes. The site is still one page — this is routing, not a multi-page split (considered and deliberately rejected 2026-08-05 for maintenance/risk reasons). Sub-view URLs (e.g. `/scheduling/requests`) are a possible future step. Deep links work on both the apex and `www.` — the apex redirect rule was verified fixed later the same day (see Hosting notes above).

**2026-08-03 — API proxy (security refactor).** Prompted by "can we remove the password?": the embedded Airtable PAT was readable by anyone (8 pages + public git history). All Airtable access now proxies through the worker (see Architecture). Code pushed on the **`api-proxy` branch**; deploy sequence + token rotation checklist in `SCHEDULING_TODO_TOM.md` (2026-08-03 section). Two pages existed only in the repo, not this folder — `preaching/index.html` and `cbsetup.html` — both refactored and copied back here. Removing the password gate is now a safe follow-up decision once the worker is deployed and tokens rotated.

## Recent changes (July 2026)

Shipped 2026-07-30 in one batch:

- **Tab restructure (Courses / Scheduling / Teachers)** — see the Site sections list above and the Scheduling Tool section below. New top-level Courses tab (id `catalog`); Scheduling slimmed to send/receive; My Profile now on Teachers tab; "Online Courses" → "Online Studies" under Resources. Course-first requests via `requestCourseFromCatalog()`.
- **ABF Classes cards are text-only** — leader photos and "[ Leader Photo ]" placeholders removed. Each card now opens with a colored `abf-banner` (class name in bold italic; olive/terra/steel/gold/brown rotation). The `Photo` field in the Airtable ABF Classes table and the JS seed data is no longer displayed.
- **Facility map on Home** — `facility-map.pdf` (LEFC Facility Map 2027) at site root, with a thumbnail card (`.map-card`, `photos/facility-map-thumb.jpg`) in Key Announcements linking to the PDF.
- **Facility map annotated (2026-07-30)** — A1/A2 relabeled ABF → MULTI-USE; rooms A3–A6 (pg 1) and D6/D7 (pg 2) now show ABF class assignments by service (`ABF` heading at top of the room, `1st  <Class>` / `2nd  <Class>` in the middle, red room tag at the bottom). The room labels are **baked into a raster image** inside the PDF, so edits are done as vector overlays via PyMuPDF — white-out box over the old label, then redraw. Regenerate `photos/facility-map-thumb.jpg` (900×1165, page 1 render) after any map change.

## Recent changes (April 2026)

Tom shipped a batch of profile/registration changes — see `SCHEDULING_TODO_TOM.md` for the full list. Highlights:

- **Per-person sign-in via last 4 of phone** is live. Site defaults to read-only past the password gate.
- **"Get to know me" tagline** — new 140-char field on every teacher profile.
- **Statement of Faith affirmation** — checkbox: *"I have read and affirm LEFC's Statement of Faith and Matters of Faith and Practice and will teach in alignment with both."* Auto-stamps date.
- **Weeks taught** (replaced "have you taught before?") — buckets: 0, 1–9, 10–24, 25+. Stage auto-derived: 0 / 1–9 → Up & Comer; 10–24 → Active; 25+ → Veteran.
- **Past venues** + **relevant training** are now chip lists with pre-populated common options.
- "In what contexts do you intend to teach?" question removed (legacy data preserved in Airtable).
- Header polish: LEFC|U badge removed (redundant with logotype); identity button is now "Teacher & Leader Sign In" CTA.

---

## Walkthrough videos

### Vimeo (embedded on the site)

Two Vimeo videos walk through the scheduling tool. They're embedded in two places: the Home tab "Key Announcements" section (side-by-side, leaders left / teachers right) and the Resources → Online Studies → "Tutorials" detail page. **Note:** both videos predate the July 2026 restructure (they show My Courses / My Profile / Available Courses inside the Scheduling tab) — re-record when convenient.

- ABF Leaders walkthrough: Vimeo `1188153596`
- ABF Teachers walkthrough: Vimeo `1188153632`
- Embed: `https://player.vimeo.com/video/{ID}?title=0&byline=0&portrait=0`

### NotebookLM (separate, generated April 30, 2026)

Three NotebookLM Video Overviews exist as additional walkthrough material. Source packs and notebook URLs in `walkthroughs/INDEX.md`. The leader/teacher pair are the canonical ones; the combined video was the original prototype before splitting by audience.

---

## File map

```
ABF Resources/
├── CLAUDE.md                              ← this file
├── index.html                             ← the live site
├── 404.html
├── TODO_TOMORROW.md                       ← consolidated next-actions doc — READ THIS FIRST when picking back up
├── SCHEDULING_TOOL_AIRTABLE_SETUP.md      ← Airtable schema setup guide
├── SCHEDULING_TODO_TOM.md                 ← admin to-do list (only Tom can do these)
├── FEEDBACK_TODO_TOM.md                   ← feedback report system to-do list (Tom + Claude items, post-design-spec)
├── feedback/                              ← Feedback tab build notes (May 2026)
│   ├── README.md                          ← survey-layer architecture, decisions, outstanding work
│   ├── REPORT_DESIGN.md                   ← full design spec for Phase 2 AI-synthesized reports
│   ├── AUTOMATIONS_TOM.md                 ← (superseded by worker/) SendGrid via Airtable Automations — kept for reference
│   ├── EMAIL_AUTOMATIONS_HANDOFF.md       ← (superseded by worker/) handoff doc from the Airtable Automations attempt
│   ├── templates_export.json              ← canonical Q-JSON for all 3 active templates
│   ├── seed_templates.py                  ← idempotent re-seed script
│   ├── mockup_class_standard_report.html  ← Phase 2 visual mockup (Standard, sample data)
│   └── mockup_series_baileys_rich_towards_god.html  ← Phase 2 visual mockup (Series, real data)
├── worker/                                ← Cloudflare Worker — sends transactional emails via SendGrid
│   ├── README.md                          ← deployment guide
│   ├── wrangler.toml                      ← Cloudflare config (cron schedule, env vars)
│   └── src/index.js                       ← worker code (3 email handlers, ~280 lines)
├── walkthroughs/
│   ├── INDEX.md                           ← NotebookLM video index
│   ├── walkthrough_leaders.md             ← source pack for leader video
│   ├── walkthrough_teachers.md            ← source pack for teacher video
│   └── walkthrough_combined.md            ← original combined source pack
├── ABF Class Rosters.xlsx
├── Joshua Week N - *.pdf                  ← slide files for Joshua online course
├── facility-map.pdf                       ← LEFC Facility Map 2027 (linked from Home)
├── photos/                                ← leader photos (no longer shown on class cards) + facility-map-thumb.jpg
└── *.jpg                                  ← additional leader photos at root (unused on site)
```

---

## Operating notes for Claude

- **The user's name is Tom.** Email: `daly@lefc.net`. He's the human backstop for everything ABF.
- **Push changes via Git, then deploy separately with `wrangler`.** There are **no auto-deploys of any kind** — not Netlify-style, not from the GitHub repo. See the Architecture section above for the deploy command, and memory `reference_cloudflare.md` for the full recipe.
- **Don't auto-create new top-level docs at the root.** Use existing docs (`SCHEDULING_TODO_TOM.md`, `SCHEDULING_TOOL_AIRTABLE_SETUP.md`, this file) and the `walkthroughs/` subfolder. Add new docs to subfolders unless asked.
- **Skills to use proactively for this project**: `lefc-branding` (any visual material), `lefc-sof` (any teaching/doctrinal content), `lefc-rock` (Rock RMS context if it ever comes up).
- **For walkthrough/training content, default to the leader/teacher split** — confirm audience up front and produce two versions.
- **Reference, don't duplicate.** If something's already in `SCHEDULING_TODO_TOM.md` or `SCHEDULING_TOOL_AIRTABLE_SETUP.md`, link/refer rather than copying.
