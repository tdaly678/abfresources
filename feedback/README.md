# Feedback Tab — Build Notes (May 2026)

Reference doc for the Feedback feature on abfresources.com. Captures what was built, why, and what's left. Future Claude sessions: read this before touching the Feedback tab — it explains decisions that aren't obvious from the code.

---

## What this is

The Feedback tab is a self-service survey system for ABF teachers and leaders, branded under **LEFC|U** (the new adult-ministry brand). Teachers create surveys from templates, share via short link or QR, respondents fill on phones, and teachers see aggregated results. Backed by Airtable.

Live at: `abfresources.com` (Feedback tab) and `abfresources.com/<5-digit code>` (public survey URLs).

---

## Three active templates

| Template | Length | Use case | Airtable ID |
|---|---|---|---|
| **Class Feedback (Standard)** | 10 Qs · ~2 min | Default for a single class or short series. Walk-through-a-passage style. | `rechhUfDL9s313g5V` |
| **Topical Class Feedback** | 11 Qs · ~2 min | Topical classes built on biblical principles rather than expositing a passage. Asks whether the principles came through clearly *and* whether they were grounded in Scripture vs. opinion. | `recUd0Oz8VjwZqOj8` |
| **Series Feedback (End-of-Series)** | 17 Qs · ~5 min | Multi-week wrap-up. Includes attendance, growth-in-understanding rating (1–10), component dials, three takeaway slots, goal-achievement reflection, qualitative highlights. | `recsgDN8lDevXp557` |

The legacy **"ABF Teaching Feedback"** template (8 generic Qs, predates this work) is **archived** (Active=false) but recoverable via the Airtable UI.

All three end with the same optional open box, `q_anything_else` (long_text, not required): "Anything else you'd like your teacher to know?" Added 2026-11-24 after `q_overall`. Forms read questions from the live template, so open forms pick it up too; older responses simply lack the key. Write-ins like this reach the end-of-survey AI report with no worker change, since `buildReportData` passes every non-empty answer through to the model.

Canonical question structures live in `templates_export.json` in this folder. To restore Airtable to that state any time: `python3 feedback/seed_templates.py` (idempotent). Run `--dry-run` first: it prints live vs export question ids and writes nothing. With no `AIRTABLE_TOKEN` in the environment it prompts for the admin PIN and PATCHes each template by `airtable_id` through the worker's `/api/proxy`, so no Airtable token is needed on the Mac.

---

## Question types supported by the public form

The renderer is `pfRenderQuestion` in `index.html`. To add a new template that uses an existing type, no code change is needed — just write the JSON. Adding a *new type* requires extending the renderer, the answer-collection logic, the responses dashboard renderer, *and* the print-PDF renderer.

| Type | What it is | Stored as |
|---|---|---|
| `rating` | N-point Likert with `min`, `max`, `minLabel`, `maxLabel`. Rendered as a row of numbered buttons with anchors above showing "1 = X" / "N = Y" in gold chips. Both 1–5 and 1–10 are in use. | string of the number |
| `single_choice` (or `choice`) | Radio buttons with `options[]`. | string of the chosen option |
| `multi_select` | Pill-shaped checkboxes with `options[]`. | array of chosen options |
| `plus_minus` | Three-button less / about right / more for each item in `components[]`. The signature feature for component-calibration feedback. | object `{component: '-' \| '=' \| '+'}` |
| `text` (default) | Short answer. | string |
| `long_text` (or `textarea`) | Multi-line answer. | string |
| `date` | HTML date input. | ISO date string |
| `section` | Display-only heading (`label`, optional `help`). Never answered, never numbered, not counted in "N questions". Added 2026-11-30. | nothing |
| `matrix` | `rows[]` x `columns[]`, one pick per row. Numeric columns (e.g. `"1"`..`"10"`) may carry `minLabel` / `maxLabel` anchors; text columns (e.g. `"N/A or Unsure"`, `"Just right"`) work too and may be mixed with numbers. Required means every row answered. Phones: each row stacks with its choices as buttons (1-10 wraps to two rows of five, a text column like N/A gets its own line). Added 2026-11-30. | object `{row: column}` |

**Rating labels:** a `rating` with no `minLabel` / `maxLabel` key still falls back to "Lower" / "Higher"; a label set to `""` is simply left off (no empty chip), and with both empty no anchor row renders.

### Conditional questions: `showIf`

Any question or section may carry `"showIf": {"q": "<question id>", "equals": "<value>"}` (added 2026-11-30 for WBF). Matching is a string compare, or "includes" when the controlling answer is a multi_select array.

- **Online form:** the block is hidden until the condition holds (`pfWireShowIf`). Hidden blocks have their controls disabled, so they are never required, and when an answer flips (Yes to No) their answers are cleared on the spot. `pfCollectAnswers` also skips hidden questions, so their answers are never submitted.
- **Dashboard / results:** a showIf question's "answered" count is out of the respondents who met the condition; a section shows "N of M respondents".
- **Paper:** paper can't hide anything, so the section heading prints the instruction, e.g. "Table leaders only: answer this section only if you answered Yes to question 1." A showIf question with no matching section heading prints its own "(Answer only if ...)" line. Templates containing a matrix print single column, so the compact sheet may run to 2 pages.
- **Worker:** `buildReportData` drops sections and passes `rows`, `columns`, `showIf` to the model; matrix answers go through as objects. No other report change.

### Ending a section: `endsSection`, and the optional name question `q_name` (added 2026-11-30)

- **`"endsSection": true`** on any question draws a rule above it that closes the section before it: a terra line online (`.pf-section-end`) and on paper (`.psection-end`). On paper it also stops the section's "answer only if" condition from carrying over, and the `/wbfresults` "Table leader section" view stops there.
- **`q_name`** (by id, `fbIsNameQ`) is a respondent's optional name, used on anonymous group forms. Online it is an ordinary optional `text` question. On paper it prints unnumbered as "Name (optional): ________" with its help line. Summaries (Feedback tab and `/wbfresults`) show "N of M gave a name" instead of listing names, Individual views show it as the response's name rather than as an answer row, and the AI report (`buildReportData`) never sees it.
- **`q_email`** (by id, `fbIsEmailQ`, added 2026-11-30 later) is the respondent's optional email, placed right after `q_name`. It stays `type: "text"` in the template so every other reader treats it as text, but the form renders it with `inputmode="email"` / `autocomplete="email"` (phone email keyboard; deliberately not `type="email"` so the browser's own bubble doesn't replace our message). It is never required; if filled, it must pass the same shape check as the built-in email (`fbEmailShapeOk`), otherwise submit is blocked with an inline message under the field ("Please enter a valid email address (like name@example.com), or leave it blank."). On paper it prints unnumbered as "Email (optional): ________" directly under the name line; when the two share the same help text, it prints once, under the email line. Summaries show "N of M gave an email" and never list addresses; Individual views and both CSVs show it as the response's email (Submitter Email, falling back to `Answers.q_email`, via `fbRespEmail` / the `/wbfresults` loader). The AI report never sees it (`PRIVATE_IDS` in `buildReportData`).

---

## Public form invariants

- Built-in respondent **Name** AND **Email** are both required. (Tom's call — overrides the research recommendation toward anonymity.) **Exception (2026-11-30):** `FB_GROUP_FORMS` forms (WBF) show neither; see the WBF section.
- Email is shape-validated client-side.
- Auto-share QR banner appears at the top of every survey (`?f=slug` page) — teachers can pull up the survey on a laptop and screenshot/right-click the QR for slides/texts.
- Rating questions show "1 = X" / "N = Y" anchors *above* the buttons with the scale number rendered as a gold chip pinned to its end, so meaning is clear before clicking.

---

## Browse Templates feature

Subnav button **Browse Templates** (visible to *everyone*, signed in or not). Lists every **Active** template (inactive ones, like the WBF pair, stay out of the list but their forms still load by link, since the public form looks templates up by id) with name, description, question count, estimated time, and a chip summary of question types. **Preview button** opens a fullscreen rendered preview using the same `#public-feedback` overlay real respondents see — same styling, name/email/Submit disabled. Esc or "Close preview" returns to the portal. **Download printable PDF button** opens a print-formatted single-page LEFC|U-branded PDF.

---

## Responses dashboard

`openFbResponsesModal` has two views:

- **Summary** (default): per-question aggregates. Rating means + distribution bars, choice counts, multi-select chip ranking with %, plus_minus rendered as stacked bars (terra=less, cream=same, olive=more), text answers as bullet lists.
- **Individual responses**: per-respondent cards.

Toolbar: Summary toggle · Individual toggle · **Export CSV** · **Copy report bundle**. The bundle copies a structured JSON of form metadata, template, and all responses to clipboard for paste-into-Claude AI synthesis (the MVP for the Phase 2 AI report ambition).

---

## Printable PDFs

Every template card and every open/my-survey card has a "Download printable PDF" button. Opens a new tab with print-formatted HTML and auto-fires `window.print()` → "Save as PDF" is one click in modern browsers.

- Single-page layout, US Letter, 0.4" margins
- LEFC|U branded: terra-cotta accent (#AA3B24), gold rule, dark-brown headlines
- Auto-2-column for templates with > 11 questions (Series template fits cleanly)
- Paper-fillable rendering per question type (circles for ratings, boxes for choices, lined fields for text, plus/minus matrix table)
- Survey-specific PDFs include the form's unique 5-digit code + QR pointing to the digital fill-out URL — groundwork for the future scan-and-link workflow
- Template-only PDFs leave the code area blank for the teacher to write in
- **Large print** (button labeled just "Large print" since 2026-11-30, because page counts vary by template) — a second button next to each "Download printable PDF" (template cards, open/my-survey cards, and the template preview banner). Added Oct 2026 after Agape feedback that the compact sheet was hard to read. `openFbPrintView({ …, largePrint: true })` appends `fbLargePrintCss()` overrides: ~12.5pt body / 12pt labels, line-height ~1.45, 0.6" margins, bigger rating circles and checkboxes, taller write-in lines, never two-column. Class Standard (10 Q) and Topical (11 Q) land on 2 pages; Series (17 Q) runs to 3. Re-measured 2026-11-24 after adding `q_anything_else` (headless Chromium, Letter): the compact sheet is still 1 page for all three. The compact one-page sheet stays the default.

---

## WBF Fall 2026 Psalms surveys (added 2026-11-30)

Two surveys for Linsey Smoker (Women's Bible Fellowship), one per class, built on the section / matrix / showIf types above. Created in Airtable by Albert via the admin proxy; source doc and IDs live outside the repo in `~/Projects/abfresources-audit/wbf/`.

| Class | Form | Slug | Template (Active=false) |
|---|---|---|---|
| WBF Collective | `reco1u2LjJF3Du3gU` | 53399 | `rec1Lr76rjfRZoyMz` |
| Study the Word | `rec5cxS2lAq1y2KPO` | 29218 | `recfZ3wql9RTkMX4f` |

- Teacher record "Linsey Smoker" `recsg5wlswMWjeNbh` is Active=false, so she is in no teacher picker, roster or scheduling list.
- **`FB_GROUP_FORMS`** (index.html, keyed by slug) is the one list of these forms. A form in it is unlisted from Open Surveys, shows no teacher line online ("Feedback for ...") or on paper ("Teacher: ..."), just its title and description, gets neutral thank-you and email-placeholder wording, and its paper sheet prints its `shortUrl` (`abfresources.com/wbf/collective`, `/wbf/studytheword`) as the QR and URL while still showing the 5-digit code. The online share banner keeps the usual `?f=` QR.
- **Anonymous by default, optional name at the end (2026-11-30, Tom's request).** The WBF forms show no built-in name or email. The last question is `q_name` ("Name (optional)", help "Only if you'd like a follow-up.", never required, no showIf, `endsSection` so it sits outside the table leader section). On submit, Submitter Name is the q_name answer if given, else `Anonymous`; Submitter Email is blank; q_name also stays in Answers. Paper drops "Name:" from the header (Date stays) and prints the name line at the end. Flow D reads "New anonymous response to ..." / "Someone just submitted an anonymous response" when no name was given. The template preview of a template containing `q_name` also leaves out name and email. Non-WBF forms are unchanged. Airtable gets `q_name` when Albert runs `python3 feedback/seed_templates.py` (export keeps both templates Active=false).
- **Optional email after the name (2026-11-30 later, Tom approved).** Both WBF templates now end `q_name`, `q_email` ("Email (optional)", same help, never required, no showIf; `q_name` keeps `endsSection`). On submit, Submitter Email is the q_email answer if given, else blank; q_email also stays in Answers. Flow D wording is unchanged. Airtable gets `q_email` when Albert runs `python3 feedback/seed_templates.py` (dry run shows only the two WBF templates adding `q_email`, 18 to 19 questions).
- The first question, "Did you serve as a table leader this semester?", controls the "Table leaders only" section (`showIf` on the section and each of its questions).
- **Links:** `abfresources.com/wbf` (chooser page, `wbf/index.html`), `/wbf/collective`, `/wbf/studytheword`, `/53399`, `/29218` (real stub folders, query string carried through). No `_redirects` rules: these are real directories, and Workers Assets already sends `/wbf` to `/wbf/`.
- **Results:** `abfresources.com/wbfresults` (password page). It calls `POST /api/survey/fbresults {group:'wbf', password}` on the worker, which checks sha256 of the password against sha256 of the worker secret `WBF_RESULTS_PASSWORD` (or accepts an admin Bearer token), is rate-limited like `/api/survey/results`, and returns only the two forms (title, slug, template questions) and their responses (Submitter Name, Submitter Email, Submitted At, Answers), minus "Test - Automation" rows. The group config is `FB_RESULTS_GROUPS` in `worker/src/api.js`; another group is one more entry plus its own secret.
- **Notifications:** Flow D emails Linsey per response with a link to `/wbfresults` (`buildGroupResultsResponseEmail`) instead of the Feedback tab, which she can't sign in to.
- **No AI report yet:** both forms have a blank `Closes At` on purpose, so flow G never auto-sends. Setting a close date after `REPORT_AUTO_SEND_CUTOFF` would make it eligible; the report would then email Linsey with the generic ABF teacher wording.
- **Paper + QR:** compact (2 pages each) and large print (4 pages each) PDFs, QR codes and a flyer were generated from the real print view into the audit folder, not the repo. The four survey PDFs were regenerated 2026-11-30 with `q_name`, and again the same evening with `q_email` (still 2 / 4 pages, QRs re-decoded); the flyer was not affected. `wbf_deliverables.tgz` (PDFs + `qr/`) was rebuilt with `COPYFILE_DISABLE=1` so it has no `._` files.
- Checks: `node worker/test/wbf-results.test.mjs`.

---

## Brand: LEFC|U

Adult ministry at LEFC is now branded **LEFC|U** (LEFC University), not "LEFC Adults." This applies to anything we build for ABF or adult ministry going forward. Format: literal characters `LEFC|U` (no spaces around the pipe). Terra-cotta `#AA3B24` is the current accent until told otherwise.

---

## What was deliberately cut from the templates

Pulpit-evaluation rubrics (Chapell, Robinson, WTS, TEDS) include 25–40 items. We deliberately excluded:

- **Voice / gestures / posture / pulpit presence** — pulpit-centric, not classroom-relevant
- **Christ-centeredness / gospel connection** as a student-facing question — students often can't evaluate it well, and asking risks turning the form into a doctrinal audit. Better surfaced via elder/peer review.
- **Demographics** — adds friction, harms anonymity
- **Use of original languages, biblical theology, cross-references** — too technical for student feedback; teacher self-reflection territory
- **Prayer / opening / announcements / logistics** — not the teacher's content; surveying these confuses the instrument

These should be gathered through other channels (peer review, teacher self-reflection, annual program-level survey), not bolted onto the per-class form.

---

## Outstanding work (deferred from this session)

1. **Airtable Automations** for the lifecycle:
   - (a) **email teacher when a new response lands** — full setup spec in `AUTOMATIONS_TOM.md` in this folder. Uses SendGrid via Airtable's Run-script action; same pattern as the scheduling automations in `SCHEDULING_TODO_TOM.md`.
   - (b) auto-flag forms past `closesAt` as Closed in the UI — not yet specced; daily-scheduled "Update Record" automation when ready.
2. **Stated Goals field on Feedback Forms** (Airtable schema change) — would let respondents directly rate goal achievement instead of a freeform question. Worthwhile if/when the Series template gets used regularly.
3. **Phase 2: AI-synthesized reports** — full design spec is now in **`REPORT_DESIGN.md`** in this folder, with companion mockups (`mockup_class_standard_report.html`, `mockup_series_baileys_rich_towards_god.html`). Spec covers: five-dimension radial + interpretive key (Balanced / Heady Egg / Pep Talk / Lecture Mode), per-template section layout, AI prompt rules (no fabricated context, 70/30 candid-coaching tone), Cloudflare Pages Function + Airtable Automation architecture for on-demand button + auto-close + email. Implementation roadmap is in 4 phases (Phase 1 = on-demand button MVP). Read `REPORT_DESIGN.md` before building.
4. **Scan-and-match for paper responses** — every survey-specific printable PDF includes the unique 5-digit code + QR. Manual transcription works today (volunteer types responses into `abfresources.com/<code>`). Future: vision-based intake (Claude vision or OCR service) reads scanned PDFs and populates digital responses. Same infra decision as #3.

---

## File map

```
feedback/
├── README.md                                        — this file
├── REPORT_DESIGN.md                                 — full design spec for Phase 2 AI-synthesized reports
├── templates_export.json                            — canonical question JSON: the 3 active templates + the 2 inactive WBF ones (seed keeps them Active=false)
├── seed_templates.py                                — idempotent re-seed script (reads templates_export.json)
├── mockup_class_standard_report.html                — Phase 2 visual mockup (Standard template, sample data)
└── mockup_series_baileys_rich_towards_god.html      — Phase 2 visual mockup (Series template, real Baileys data)
```

The actual implementation (renderer, dashboard, print view, etc.) lives in the single-file `index.html` at the project root.

---

## Key commits (this build, May 2026)

- `c67185c` — Feedback tab: new question types, aggregate dashboard, QR code, name+email required
- `63ecf52` — Stronger field affordances (defined `--cream` tokens, sturdy borders, focus rings)
- `3301bfb` — Rating questions: explicit `1 = X` / `N = Y` anchors with gold chips
- `270af64` — Auto-render QR + share banner at top of every survey
- `851493a` — Browse Templates with full survey previews
- `bb73d5d` — Defined `--cream` CSS tokens; preview banner full-width opaque
- `1d26508` — `Download printable PDF` for templates + open surveys
- `03201fc` — Rebrand: LEFC Adults → LEFC|U
- `34aa9b3` — Resources tab rename + subnav reorder + header subtitle update
- `703b01d` — Header: "LEFC ABF Resources" → "LEFC|U ABF Resources"
