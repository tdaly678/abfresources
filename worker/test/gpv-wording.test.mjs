// Local render checks for Global Partner Visit (GPV) vs teaching-request wording.
// No network, no mail, no Airtable: it only calls the pure email builders.
//
//   node worker/test/gpv-wording.test.mjs
//
// The builders are not exported from src/index.js, so this copies the worker
// source into a temp dir, appends a named export, and imports that copy. It
// also loads the pre-GPV baseline (BASELINE_COMMIT) the same way, if git is
// available, and checks that regular teaching-request emails are byte-identical
// to what they were before the GPV change.
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const BASELINE_COMMIT = '514b4b3';
const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, '..', 'src');
const BUILDERS = [
  'buildNewRequestEmail', 'buildCoLeaderFyiEmail', 'buildStatusChangeEmail',
  'buildCounterResolvedEmail', 'buildWithdrawnEmail', 'buildLeaderReminderEmail',
  'buildReminderEmail', 'buildRequestClosedEmail', 'buildUpcomingClassEmail',
];

async function loadModule(indexSource, label, extra = []) {
  const dir = mkdtempSync(join(tmpdir(), `abf-gpv-${label}-`));
  copyFileSync(join(srcDir, 'api.js'), join(dir, 'api.js'));
  const names = [...BUILDERS, ...extra];
  writeFileSync(join(dir, 'index.mjs'), `${indexSource}\nexport { ${names.join(', ')} };\n`);
  return import(pathToFileURL(join(dir, 'index.mjs')).href);
}

const cur = await loadModule(readFileSync(join(srcDir, 'index.js'), 'utf8'), 'cur',
  ['requestKind', 'isGpvRequest', 'GPV_KIND', 'TEACHING_KIND']);

let base = null;
try {
  const src = execFileSync('git', ['show', `${BASELINE_COMMIT}:worker/src/index.js`],
    { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  base = await loadModule(src, 'base');
} catch { /* no git: skip the byte-identical comparison */ }

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message.split('\n').join('\n       ')}`); }
}
const has = (s, needle, what) => assert.ok(s.includes(needle), `${what} missing ${JSON.stringify(needle)}\n--- got ---\n${s.slice(0, 600)}`);
const hasNot = (s, needle, what) => assert.ok(!s.includes(needle), `${what} should not contain ${JSON.stringify(needle)}`);
const teachingLang = /\bteach(ing)?\b|to teach|teaching request/i;

// ── Fixtures ────────────────────────────────────────────────────────────────
const portalUrl = 'https://www.abfresources.com/?tab=scheduling';
const GPV_TEACHER = { teacherName: 'LEFC Mobilization', teacherEmail: 'a.garver@lefc.net' };
const REG_TEACHER = { teacherName: 'Gary Hoover', teacherEmail: 'gary@example.com' };
const common = {
  leaderName: 'Scott Galen', leaderEmail: 'scott@example.com',
  className: 'Koinonia', service: '1st Service', room: 'A5',
  portalUrl,
};
const gpvCourse = 'The Millers, East Asia';
const regCourse = 'Ruth';

// ── Detection ───────────────────────────────────────────────────────────────
console.log('Detection');
check('teacher email a.garver@lefc.net (any case) is GPV', () =>
  assert.ok(cur.isGpvRequest({ teacherEmail: ' A.Garver@LEFC.net ', teacherName: 'X' })));
check('teacher record named LEFC Mobilization is GPV', () =>
  assert.ok(cur.isGpvRequest({ teacherName: 'LEFC Mobilization' })));
check('course title starting "Global Partner Visit" is GPV', () =>
  assert.ok(cur.isGpvRequest({ teacherName: 'Someone', courseTitle: 'Global Partner Visit: the Millers' })));
check('class name starting "Global Partner Visit" is GPV', () =>
  assert.ok(cur.isGpvRequest({ className: 'Global Partner Visits' })));
check('regular teacher is not GPV', () =>
  assert.ok(!cur.isGpvRequest({ ...REG_TEACHER, courseTitle: regCourse, className: 'Koinonia' })));
check('Elders account is not GPV', () =>
  assert.ok(!cur.isGpvRequest({ teacherName: 'LEFC Elders', teacherEmail: 'elders@lefc.net' })));
check('requestKind returns GPV_KIND / TEACHING_KIND', () => {
  assert.equal(cur.requestKind({ ...GPV_TEACHER }), cur.GPV_KIND);
  assert.equal(cur.requestKind({ ...REG_TEACHER }), cur.TEACHING_KIND);
});

// ── Per-flow cases ─────────────────────────────────────────────────────────
// Each case: builder, args (without kind), GPV expectations.
const cases = [
  {
    flow: 'A new request (teacher)', fn: 'buildNewRequestEmail',
    args: { sundayDates: ['2026-12-06'], message: 'Hope this works!' },
    subject: 'Global Partner Visit request: Koinonia, Dec 6, 2026 (from Scott Galen)',
    body: ['asked you to schedule a Global Partner Visit in Koinonia', 'Hi Global Partner Visits team,', 'Visit: ' + gpvCourse],
  },
  {
    flow: 'A co-leader FYI', fn: 'buildCoLeaderFyiEmail',
    args: { recipientName: 'Nick Desiato', sundayDates: ['2026-12-06'], message: '' },
    subject: 'FYI: Scott Galen sent a Koinonia Global Partner Visit request to the Global Partner Visits team, Dec 6, 2026',
    body: ['asked the Global Partner Visits team (LEFC Mobilization) to schedule a Global Partner Visit in Koinonia'],
  },
  {
    flow: 'B accepted (to leader)', fn: 'buildStatusChangeEmail',
    args: { status: 'Accepted', teacherResp: 'Looking forward to it', requestedDates: ['2026-12-06'], counterDates: [] },
    subject: 'LEFC Mobilization accepted your Global Partner Visit request, Koinonia',
    body: ['responded "Accepted" to your request for a Global Partner Visit in Koinonia'],
    html: ['responded Accepted to your request for a Global Partner Visit in Koinonia'],
  },
  {
    flow: 'B declined (to leader)', fn: 'buildStatusChangeEmail',
    args: { status: 'Declined', teacherResp: '(no note from the teacher)', requestedDates: ['2026-12-06'], counterDates: [] },
    subject: 'LEFC Mobilization declined your Global Partner Visit request, Koinonia',
    body: ['to your request for a Global Partner Visit in Koinonia'],
  },
  {
    flow: 'B counter-proposed (to leader)', fn: 'buildStatusChangeEmail',
    args: { status: 'Counter-Proposed', teacherResp: 'How about the 13th?', requestedDates: ['2026-12-06'], counterDates: ['2026-12-13'] },
    subject: 'LEFC Mobilization suggested different Sundays for your Global Partner Visit request, Koinonia, Dec 13, 2026',
    body: ["can't do the Sundays you requested for the Global Partner Visit in Koinonia"],
    html: ['suggested different Sundays for your Global Partner Visit in Koinonia'],
  },
  {
    flow: 'B counter resolved, accepted (to teacher)', fn: 'buildCounterResolvedEmail',
    args: { status: 'Accepted', agreedDates: ['2026-12-13'], leaderReply: '' },
    subject: 'Confirmed: Global Partner Visit in Koinonia, Dec 13, 2026',
    body: ['accepted the Sundays you suggested for the Global Partner Visit in Koinonia', 'Hi Global Partner Visits team,'],
  },
  {
    flow: 'B counter resolved, declined (to teacher)', fn: 'buildCounterResolvedEmail',
    args: { status: 'Declined', agreedDates: ['2026-12-06'], leaderReply: 'Sorry, that one is taken.' },
    subject: 'Scott Galen declined the Sundays you suggested for the Global Partner Visit in Koinonia',
    body: ['declined the Sundays you suggested for the Global Partner Visit in Koinonia'],
  },
  {
    flow: 'B withdrawn (to teacher)', fn: 'buildWithdrawnEmail',
    args: { requestedDates: ['2026-12-06'], note: 'Plans changed.' },
    subject: 'Scott Galen withdrew their Global Partner Visit request for Koinonia',
    body: ['withdrew their request for a Global Partner Visit in Koinonia', 'Hi Global Partner Visits team,'],
  },
  {
    flow: 'E pending reminder (to teacher)', fn: 'buildReminderEmail',
    args: { sundayDates: ['2026-12-06'], daysPending: 6 },
    subject: 'Reminder: Scott Galen is waiting on your Global Partner Visit request, Koinonia, Dec 6, 2026',
    body: ["Scott Galen's request for a Global Partner Visit in Koinonia has been waiting 6 days", 'Hi Global Partner Visits team,'],
  },
  {
    flow: 'E counter reminder (to leader)', fn: 'buildLeaderReminderEmail',
    args: { requestedDates: ['2026-12-06'], counterDates: ['2026-12-13'], daysWaiting: 5 },
    subject: 'Reminder: LEFC Mobilization suggested different Sundays for your Global Partner Visit request, Koinonia, Dec 13, 2026',
    body: ['suggested different Sundays for your Global Partner Visit in Koinonia 5 days ago'],
  },
  {
    flow: 'E auto close, dates passed', fn: 'buildRequestClosedEmail',
    args: { reason: 'dates', sundayDates: ['2026-12-06'], daysWaiting: 12 },
    subject: "Closed: Scott Galen's Global Partner Visit request for Koinonia, Dec 6, 2026",
    body: ['The Sundays in this Global Partner Visit request have started to pass', 'if Koinonia would still like a Global Partner Visit'],
  },
  {
    flow: 'E auto close, unanswered', fn: 'buildRequestClosedEmail',
    args: { reason: 'unanswered', sundayDates: ['2027-01-10'], daysWaiting: 20 },
    subject: "Closed: Scott Galen's Global Partner Visit request for Koinonia, Jan 10, 2027",
    body: ['This Global Partner Visit request went 20 days without an answer'],
  },
  {
    flow: 'F one-month heads-up', fn: 'buildUpcomingClassEmail',
    args: { sundayDates: ['2026-12-06'], daysUntil: 30 },
    subject: 'One month out: Global Partner Visit in Koinonia, Dec 6, 2026',
    body: ['a Global Partner Visit is scheduled in Koinonia, on Sunday, December 6, 2026', 'Hi Global Partner Visits team and Scott,', 'Scheduled with: LEFC Mobilization'],
  },
];

for (const c of cases) {
  console.log(`\n${c.flow}`);
  const gpvArgs = { ...common, ...GPV_TEACHER, courseTitle: gpvCourse, ...c.args };
  const regArgs = { ...common, ...REG_TEACHER, courseTitle: regCourse, ...c.args };
  const gpvKind = cur.requestKind(gpvArgs);
  const regKind = cur.requestKind(regArgs);
  const g = cur[c.fn]({ ...gpvArgs, kind: gpvKind });
  const r = cur[c.fn]({ ...regArgs, kind: regKind });

  check(`GPV subject: ${c.subject}`, () => assert.equal(g.subject, c.subject));
  // HTML wraps names in <strong> and puts detail rows in table cells, so
  // compare against tag-stripped, whitespace-collapsed text. "Label: value"
  // rows become "Label value".
  const htmlText = g.html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').replace(/ ([,.'])/g, '$1');
  for (const b of c.body) check(`GPV plain has "${b}"`, () => has(g.plain, b, 'plain'));
  for (const b of (c.html || c.body)) {
    const want = b.replace(/^(Visit|Scheduled with): /, '$1 ');
    check(`GPV html has "${want}"`, () => has(htmlText, want, 'html'));
  }
  check('GPV subject, plain and html have no em dash', () => {
    hasNot(g.subject, '—', 'subject');
    hasNot(g.plain, '—', 'plain');
    hasNot(g.html, '—', 'html');
    hasNot(g.html, '&mdash;', 'html');
  });
  check('GPV subject/body have no teaching language', () => {
    assert.ok(!teachingLang.test(g.subject), `subject: ${g.subject}`);
    // "(no note from the teacher)" is a fixture value, not template wording.
    const plain = g.plain.replace('(no note from the teacher)', '');
    const m = plain.match(teachingLang);
    assert.ok(!m, `plain contains "${m && m[0]}"`);
  });
  check('regular request subject is not labeled GPV', () => {
    hasNot(r.subject, 'Global Partner Visit', 'regular subject');
    hasNot(r.plain, 'Global Partner Visit', 'regular plain');
  });
  if (base) {
    check(`regular request unchanged vs ${BASELINE_COMMIT} (subject, plain, html)`, () => {
      const b = base[c.fn](regArgs);
      assert.equal(r.subject, b.subject);
      assert.equal(r.plain, b.plain);
      assert.equal(r.html, b.html);
    });
  }
}

// /run/fyi-copy calls buildNewRequestEmail / buildReminderEmail with no kind.
// Even with the GPV teacher those must render exactly as before.
console.log('\n/run/fyi-copy unchanged (no kind passed)');
if (base) {
  for (const [fn, args] of [
    ['buildNewRequestEmail', { ...common, ...GPV_TEACHER, courseTitle: gpvCourse, sundayDates: ['2026-12-06'], message: 'Hi', leaderEmail: '' }],
    ['buildReminderEmail', { ...common, ...GPV_TEACHER, courseTitle: gpvCourse, sundayDates: ['2026-12-06'], daysPending: 6 }],
  ]) {
    check(`${fn} without kind is byte-identical to ${BASELINE_COMMIT}`, () => {
      const a = cur[fn](args), b = base[fn](args);
      assert.equal(a.subject, b.subject); assert.equal(a.plain, b.plain); assert.equal(a.html, b.html);
    });
  }
} else {
  console.log('  skip (git baseline unavailable)');
}

// Static check: /run/fyi-copy's render calls still pass no kind.
check('renderFyiCopy source passes no kind', () => {
  const src = readFileSync(join(srcDir, 'index.js'), 'utf8');
  const start = src.indexOf('async function renderFyiCopy');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  assert.ok(start > 0 && !/\bkind\b/.test(body), 'renderFyiCopy mentions kind');
});

console.log(`\n${passed} passed, ${failed} failed${base ? '' : ' (baseline comparison skipped)'}`);
process.exit(failed ? 1 : 0);
