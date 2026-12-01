// Local checks for the WBF survey support (2026-11-30). No network, no mail,
// no Airtable: fetch is mocked and only pure builders are called.
//
//   node worker/test/wbf-results.test.mjs
//
// Covers:
//   - POST /api/survey/fbresults: password via the group's secret env, wrong
//     password 401, unknown group 400, only the group's forms, only the five
//     response fields, "Test - Automation" rows dropped, secret unset 503.
//   - Flow D wording for WBF forms (link to /wbfresults, no em dashes) and the
//     regular teacher email byte-identical to BASELINE_COMMIT.
//   - buildReportData + the email-safe report builders with matrix answers and
//     section questions (sections skipped, nothing throws).
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const BASELINE_COMMIT = '635aba8';
const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, '..', 'src');
const NAMES = ['buildFeedbackResponseEmail', 'buildGroupResultsResponseEmail', 'buildReportData',
  'buildFeedbackReportEmail', 'FB_RESULTS_PAGE_BY_FORM'];

async function loadModule(indexSource, label, names) {
  const dir = mkdtempSync(join(tmpdir(), `abf-wbf-${label}-`));
  copyFileSync(join(srcDir, 'api.js'), join(dir, 'api.js'));
  writeFileSync(join(dir, 'index.mjs'), `${indexSource}\nexport { ${names.join(', ')} };\n`);
  return import(pathToFileURL(join(dir, 'index.mjs')).href);
}

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

const cur = await loadModule(readFileSync(join(srcDir, 'index.js'), 'utf8'), 'cur', NAMES);
const api = await import(pathToFileURL(join(srcDir, 'api.js')).href);

// ── Fixtures ────────────────────────────────────────────────────────────
const tpls = JSON.parse(readFileSync(join(here, '..', '..', 'feedback', 'templates_export.json'), 'utf8')).templates;
const collective = tpls.find(t => t.airtable_id === 'rec1Lr76rjfRZoyMz');
ok(collective, 'Collective template is in templates_export.json');

const tlAnswers = {
  q_table_leader: 'Yes', q_overall: '5', q_reading_plan: 'About 75%',
  q_helpful: { 'Workbook questions': '5', 'Scripture reading plan': '4', 'Video teaching': '3', 'Small group discussion': '5' },
  tl_accessibility: { 'New believers': 'N/A or Unsure', 'Women with limited experience studying Scripture': '7',
    'Long-time believers with experience studying Scripture': '10' },
  tl_groups: ['New believers'],
  q_name: 'Jane Doe',
  q_email: 'jane.doe@example.com',
};
const noAnswers = { q_table_leader: 'No', q_overall: '4', q_story: 'Psalm 23 carried me.' };

// ── 1. Flow D wording ──────────────────────────────────────────────────
ok(cur.FB_RESULTS_PAGE_BY_FORM.reco1u2LjJF3Du3gU === '/wbfresults', 'Collective form maps to /wbfresults');
ok(cur.FB_RESULTS_PAGE_BY_FORM.rec5cxS2lAq1y2KPO === '/wbfresults', 'Study the Word form maps to /wbfresults');
const g = cur.buildGroupResultsResponseEmail({ teacherName: 'Linsey Smoker', formTitle: 'WBF Collective: Fall 2026 Psalms Survey',
  submitterName: 'Jane Doe', submittedAt: '2026-12-01T15:00:00Z', resultsUrl: 'https://www.abfresources.com/wbfresults' });
ok(g.html.includes('https://www.abfresources.com/wbfresults') && g.plain.includes('/wbfresults'), 'WBF email links to /wbfresults');
ok(!/—/.test(g.subject + g.plain + g.html.replace(/<[^>]+>/g, '')), 'WBF email has no em dashes');
ok(!/your class|tab=feedback/i.test(g.plain + g.html), 'WBF email has no teacher-tab wording');
ok(g.subject === 'New response to "WBF Collective: Fall 2026 Psalms Survey" from Jane Doe' &&
  g.plain.includes('Jane Doe just submitted a response'), 'WBF email with a name names them');
for (const nm of ['Anonymous', '', 'Someone']) {
  const a = cur.buildGroupResultsResponseEmail({ teacherName: 'Linsey Smoker', formTitle: 'WBF Collective: Fall 2026 Psalms Survey',
    submitterName: nm, submittedAt: '2026-12-01T15:00:00Z', resultsUrl: 'https://www.abfresources.com/wbfresults' });
  ok(a.subject === 'New anonymous response to "WBF Collective: Fall 2026 Psalms Survey"' &&
    a.plain.includes('Someone just submitted an anonymous response') && a.html.includes('Someone just submitted an anonymous response') &&
    !/Anonymous just|from Anonymous|—/.test(a.subject + a.plain + a.html), `WBF email reads naturally for name "${nm}"`);
}

try {
  const src = execFileSync('git', ['show', `${BASELINE_COMMIT}:worker/src/index.js`],
    { cwd: join(here, '..', '..'), encoding: 'utf8', maxBuffer: 32 << 20 });
  const base = await loadModule(src, 'base', ['buildFeedbackResponseEmail']);
  const args = { teacherName: 'Josh', formTitle: 'Rich Toward God', submitterName: 'A B', submittedAt: '2026-12-01T15:00:00Z',
    portalUrl: 'https://www.abfresources.com/?tab=feedback' };
  assert.deepEqual(cur.buildFeedbackResponseEmail(args), base.buildFeedbackResponseEmail(args));
  pass++;
} catch (e) {
  if (e.code === 'ERR_ASSERTION') throw e;
  console.log('  (baseline comparison skipped:', e.message.split('\n')[0], ')');
}

// ── 2. Report builder with matrix + section ─────────────────────────────
const mkResp = (a, i) => ({ id: 'rec' + i, createdTime: '2026-12-0' + (i + 1) + 'T00:00:00Z',
  fields: { Answers: JSON.stringify(a), 'Submitted At': '2026-12-0' + (i + 1) + 'T00:00:00Z' } });
const data = cur.buildReportData({ form: { fields: { Title: 'x' } }, formTitle: 'x', teacherName: 'Linsey', className: '',
  templateName: collective.name, questions: collective.questions, responses: [mkResp(tlAnswers, 0), mkResp(noAnswers, 1)] });
ok(!data.questions.some(q => q.type === 'section'), 'report data skips sections');
ok(data.questions.find(q => q.id === 'q_helpful').rows.length === 4, 'report data carries matrix rows');
ok(data.respondents[0].answers[collective.questions.find(q => q.id === 'q_helpful').label]['Video teaching'] === '3',
  'matrix answers pass through to the model');
ok(data.ratings.some(r => r.id === 'q_overall'), 'ratings still computed');
{
  const qs = collective.questions, n = qs.length;
  ok(qs[n - 2].id === 'q_name' && !qs[n - 2].required && !qs[n - 2].showIf && qs[n - 2].endsSection,
    'q_name is second to last, optional, no showIf, ends the section');
  ok(qs[n - 1].id === 'q_email' && !qs[n - 1].required && !qs[n - 1].showIf && qs[n - 1].label === 'Email (optional)',
    'q_email is the last WBF question, optional, no showIf');
}
ok(!data.questions.some(q => q.id === 'q_name' || q.id === 'q_email') &&
  !JSON.stringify(data).includes('Jane Doe') && !JSON.stringify(data).includes('jane.doe@example.com'),
  'q_name and q_email never reach the report data');
const email = cur.buildFeedbackReportEmail({ subject: 's', recipients: [{ name: 'Linsey Smoker', email: 'x@example.com' }],
  formTitle: 'x', data, aiHtml: '<p>ok</p>', portalUrl: 'https://www.abfresources.com/?tab=feedback' });
ok(typeof email.html === 'string' && email.html.length > 200, 'report email renders with matrix/section data');

// ── 3. /api/survey/fbresults ────────────────────────────────────────────
const SECRET = 'unit-test-only-not-real';
const records = {
  reco1u2LjJF3Du3gU: { id: 'reco1u2LjJF3Du3gU', fields: { Title: 'WBF Collective', Slug: '53399', Template: ['rec1Lr76rjfRZoyMz'], Teacher: ['recsg5wlswMWjeNbh'] } },
  rec5cxS2lAq1y2KPO: { id: 'rec5cxS2lAq1y2KPO', fields: { Title: 'WBF Study the Word', Slug: '29218', Template: ['recfZ3wql9RTkMX4f'] } },
  rec1Lr76rjfRZoyMz: { id: 'rec1Lr76rjfRZoyMz', fields: { Name: 'Collective tpl', Active: false, Questions: JSON.stringify(collective.questions) } },
  recfZ3wql9RTkMX4f: { id: 'recfZ3wql9RTkMX4f', fields: { Name: 'STW tpl', Questions: '[]' } },
};
const respRows = [
  { id: 'r1', fields: { Form: ['reco1u2LjJF3Du3gU'], 'Submitter Name': 'Jane', 'Submitter Email': 'j@x', 'Submitted At': 't', Answers: '{"q_table_leader":"No"}', 'Email Sent At': 'secret-ish' } },
  { id: 'r2', fields: { Form: ['rec5cxS2lAq1y2KPO'], 'Submitter Name': 'Test - Automation 1', Answers: '{}' } },
  { id: 'r3', fields: { Form: ['recOTHERFORM'], 'Submitter Name': 'Other class', Answers: '{}' } },
  { id: 'r4', fields: { Form: ['rec5cxS2lAq1y2KPO'], 'Submitter Name': 'Ann', Answers: '{"q_table_leader":"Yes"}' } },
];
let calls = [];
globalThis.fetch = async (url) => {
  calls.push(String(url));
  const u = new URL(url);
  const parts = u.pathname.split('/').filter(Boolean); // v0, base, table, [id]
  if (parts[3]) return new Response(JSON.stringify(records[parts[3]]), { status: records[parts[3]] ? 200 : 404 });
  if (decodeURIComponent(parts[2]) === 'tblv1DxkrUiqEZsYH') {
    assert.ok(u.search.includes('fields%5B%5D=Answers'), 'responses list asks only for the needed fields');
    return new Response(JSON.stringify({ records: respRows }), { status: 200 });
  }
  return new Response('{}', { status: 404 });
};
const env = { AIRTABLE_BASE_ID: 'appTEST', AIRTABLE_TOKEN: 'tok', SESSION_SECRET: 's', WBF_RESULTS_PASSWORD: SECRET };
const post = (body, e = env) => api.handleApi(new Request('https://w.example/api/survey/fbresults', {
  method: 'POST', headers: { 'content-type': 'application/json', Origin: 'http://localhost:8000' }, body: JSON.stringify(body) }), e);

let res = await post({ group: 'wbf', password: 'wrong' });
ok(res.status === 401, 'wrong password -> 401');
res = await post({ group: 'wbf', password: '' });
ok(res.status === 401, 'empty password -> 401');
res = await post({ group: 'nope', password: SECRET });
ok(res.status === 400, 'unknown group -> 400');
res = await post({ group: 'wbf', password: SECRET }, { ...env, WBF_RESULTS_PASSWORD: '' });
ok(res.status === 503, 'secret unset -> 503');
res = await post({ group: 'wbf', password: SECRET });
ok(res.status === 200, 'right password -> 200');
const out = await res.json();
ok(out.forms.length === 2 && out.forms[0].slug === '53399' && out.forms[0].template.questions.length === collective.questions.length,
  'returns both forms with their template questions');
ok(out.responses.length === 2 && out.responses.every(r => r.formId !== 'recOTHERFORM'), 'only this group, test rows dropped');
ok(out.responses.every(r => Object.keys(r).sort().join('|') === ['Answers', 'Submitted At', 'Submitter Email', 'Submitter Name', 'formId'].sort().join('|')),
  'responses carry only the five allowed keys');
ok(!JSON.stringify(out).includes(SECRET) && !JSON.stringify(out).includes('Email Sent At') && !JSON.stringify(out).includes('Teacher'),
  'nothing else leaks');

console.log(`wbf-results: ${pass} checks passed`);
