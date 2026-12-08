// Local checks for the public feed (2026-12-08). No network: fetch is mocked
// and KV is an in-memory Map.
//
//   node worker/test/public-feed.test.mjs
//
// Covers:
//   - Anonymous GET /api/bootstrap drops inactive Teachers and ABF Leaders,
//     rows that exist only for an inactive teacher (availability, courses,
//     requests), and links / lookup names pointing at them.
//   - Bookings by an inactive LEADER with an active teacher stay (leader link
//     stripped, Requested Sundays kept). Dan Bailey (active) is untouched.
//   - Feedback Forms all stay with titles: closed 11403 / 30334 still resolve
//     by slug, WBF 53399 / 29218 still have their Template link, and the
//     WBF templates still carry their questions.
//   - The KV-cached anonymous payload is the scrubbed one.
//   - Gate tokens get the scrubbed feed; signed-in person and admin tokens
//     get the full feed, inactive records included.
//   - POST /api/survey/fbresults still returns the WBF forms.
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const api = await import(pathToFileURL(join(here, '..', 'src', 'api.js')).href);

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const sha = s => createHash('sha256').update(s).digest('hex');

// ── Fixtures (shaped like the live base) ───────────────────────────────
const JOSH_T = 'reczgzuPxeRZYCfGu';   // Joshua Bailey, teacher, inactive
const JOSH_L = 'reccqUYgsmxUC0gCn';   // Josh Bailey, leader, inactive
const LINSEY = 'recLLLLLLLLLLLLLL';   // Linsey Smoker, teacher, inactive on purpose
const DAN    = 'recDDDDDDDDDDDDDD';   // Dan Bailey, teacher, active (a different person)
const ANDREW = 'recAAAAAAAAAAAAAA';   // active teacher
const KURT   = 'recKKKKKKKKKKKKKK';   // active leader
const MOSAIC = 'recMMMMMMMMMMMMMM';
const S1 = 'recS1S1S1S1S1S1S1', S2 = 'recS2S2S2S2S2S2S2';
const TPL_STD = 'recTPLSTDTPLSTD00', TPL_COL = 'rec1Lr76rjfRZoyMz', TPL_STW = 'recTPLSTWTPLSTW00';
const WBF_COL = 'reco1u2LjJF3Du3gU', WBF_STW = 'rec5cxS2lAq1y2KPO';

const T = {
  tblorq8AWWByXzgTu: [ // ABF Classes
    { id: MOSAIC, fields: { Name: 'Mosaic', Active: true, Service: '1st Service',
      Leaders: 'Kurt Zimmerman, Josh Bailey, Lauren Timmins', 'ABF Leaders': [KURT, JOSH_L],
      Teachers: [ANDREW, JOSH_T] } },
  ],
  tbloa5MWyhbLxIoC9: [ // Teachers
    { id: ANDREW, fields: { Name: 'Andrew Huber', Active: true, Email: 'a@example.com', Phone: '717-555-1111' } },
    { id: DAN, fields: { Name: 'Dan Bailey', Active: true, Email: 'd@example.com', Phone: '717-555-2222' } },
    { id: JOSH_T, fields: { Name: 'Joshua Bailey', Active: false } },
    { id: LINSEY, fields: { Name: 'Linsey Smoker', Email: 'l@example.com', Phone: '717-555-3333' } },
  ],
  tbl3dKd7NqiS3KRqU: [ // ABF Leaders
    { id: KURT, fields: { Name: 'Kurt Zimmerman', Active: true, 'ABF Class': [MOSAIC], Phone: '717-555-4444' } },
    { id: JOSH_L, fields: { Name: 'Josh Bailey', Active: false, 'ABF Class': [MOSAIC] } },
  ],
  tblgq15R3SGaJ7V0p: [ // Courses
    { id: 'recCMARYMARTHA000', fields: { Title: 'Mary and Martha', Teacher: [JOSH_T], Available: true } },
    { id: 'recCECCLES0000000', fields: { Title: 'Ecclesiastes', Teacher: [ANDREW], Available: true } },
    { id: 'recCUNLINKED00000', fields: { Title: 'No teacher yet', Available: true } },
  ],
  tblN0ZSrYH4k9tlqM: [ // Sundays
    { id: S1, fields: { Date: '2027-01-10', 'In Session': true, Availability: ['recAVJOSH00000000', 'recAVANDREW00000'] } },
    { id: S2, fields: { Date: '2027-01-17', 'In Session': true } },
  ],
  tblVMW4uGgwPoSPo4: [ // Availability
    { id: 'recAVJOSH00000000', fields: { Key: 'Joshua Bailey - 2027-01-10', Teacher: [JOSH_T], Sunday: [S1], Status: 'Available' } },
    { id: 'recAVANDREW00000', fields: { Key: 'Andrew Huber - 2027-01-10', Teacher: [ANDREW], Sunday: [S1], Status: 'Available' } },
  ],
  tblr0brmHkKaep6ez: [ // Requests
    { id: 'recRQTOJOSH000000', fields: { 'Request ID': 'REQ-1', Status: 'Accepted', Teacher: [JOSH_T],
      'Requesting Leader': [KURT], 'ABF Class': [MOSAIC], Course: ['recCMARYMARTHA000'], 'Requested Sundays': [S1],
      'Leader Message': 'secret' } },
    { id: 'recRQBYJOSH000000', fields: { 'Request ID': 'REQ-2', Status: 'Accepted', Teacher: [ANDREW],
      'Requesting Leader': [JOSH_L], 'ABF Class': [MOSAIC], Course: ['recCECCLES0000000'], 'Requested Sundays': [S1, S2],
      'Leader Name': ['Josh Bailey'] } },
    { id: 'recRQDAN000000000', fields: { 'Request ID': 'REQ-3', Status: 'Pending', Teacher: [DAN],
      'Requesting Leader': [KURT], 'ABF Class': [MOSAIC], 'Requested Sundays': [S2] } },
  ],
  tblFuma2qufToaLV2: [ // Feedback Templates
    { id: TPL_STD, fields: { Name: 'Class Standard', Active: true, Questions: '[{"id":"q_overall","type":"scale"}]' } },
    { id: TPL_COL, fields: { Name: 'WBF Collective', Active: false, Questions: '[{"id":"q_table_leader","type":"single"},{"id":"q_name","type":"short_text"}]' } },
    { id: TPL_STW, fields: { Name: 'WBF Study the Word', Active: false, Questions: '[{"id":"q_overall","type":"scale"}]' } },
  ],
  tbl2gDQMd4zLBYC5v: [ // Feedback Forms
    { id: 'recF11403', fields: { Title: 'Kurt & Josh--Habits the Build People', Slug: '11403',
      Teacher: [JOSH_T, DAN], 'Teacher Name': ['Joshua Bailey', 'Dan Bailey'], Template: [TPL_STD],
      'ABF Class': [MOSAIC], 'Closes At': '2026-11-01T00:00:00.000Z' } },
    { id: 'recF30334', fields: { Title: 'Series survey', Slug: '30334', Teacher: [JOSH_T],
      Template: [TPL_STD], 'Closes At': '2026-10-01T00:00:00.000Z' } },
    { id: WBF_COL, fields: { Title: 'WBF Collective: Fall 2026 Psalms Survey', Slug: '53399', Teacher: [LINSEY],
      'Teacher Name': ['Linsey Smoker'], Template: [TPL_COL] } },
    { id: WBF_STW, fields: { Title: 'WBF Study the Word: Fall 2026 Psalms Survey', Slug: '29218', Teacher: [LINSEY],
      Template: [TPL_STW] } },
    { id: 'recF77467', fields: { Title: 'Mosaic 2026 Ecclesiastes', Slug: '77467', Teacher: [ANDREW], Template: [TPL_STD] } },
  ],
  tblv1DxkrUiqEZsYH: [ // Feedback Responses
    { id: 'recRESP1', fields: { Form: [WBF_COL], 'Submitter Name': 'Anonymous', Answers: '{"q_table_leader":"No"}' } },
  ],
  tblU0XGRCrWQJBPH6: [ // Settings
    { id: 'recSET1', fields: { Key: 'passwordHash', Value: sha('gatepw') } },
    { id: 'recSET2', fields: { Key: 'adminPinHash', Value: sha('9876') } },
  ],
};
const byId = {};
for (const recs of Object.values(T)) for (const r of recs) byId[r.id] = r;

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  const parts = u.pathname.split('/').filter(Boolean); // v0, base, table, [rec]
  const table = decodeURIComponent(parts[2] || '');
  if (parts[3]) {
    const r = byId[parts[3]];
    return r ? new Response(JSON.stringify(r), { status: 200 }) : new Response('{}', { status: 404 });
  }
  return new Response(JSON.stringify({ records: structuredClone(T[table] || []) }), { status: 200 });
};

function memKV() {
  const m = new Map();
  return { m, get: async k => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async k => { m.delete(k); } };
}
const kv = memKV();
const env = { AIRTABLE_BASE_ID: 'appTEST', AIRTABLE_TOKEN: 'tok', SESSION_SECRET: 's', RATE: kv,
  WBF_RESULTS_PASSWORD: 'wbfpw' };

const post = (path, body, token) => api.handleApi(new Request('https://w.example' + path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: JSON.stringify(body),
}), env);
const boot = async (token) => {
  const r = await api.handleApi(new Request('https://w.example/api/bootstrap', {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  }), env);
  return { r, j: await r.json() };
};
const ids = arr => new Set((arr || []).map(x => x.id));
const find = (arr, id) => (arr || []).find(x => x.id === id);
const PERSON_IDS = [JOSH_T, JOSH_L, LINSEY];

// ── 1. Anonymous feed ──────────────────────────────────────────────────
let { r, j } = await boot();
ok(r.status === 200 && r.headers.get('x-abf-cache') === 'miss', 'anonymous bootstrap is a cache miss first');
ok(!ids(j.teachers).has(JOSH_T) && !ids(j.teachers).has(LINSEY), 'inactive teachers dropped');
ok(ids(j.teachers).has(ANDREW) && ids(j.teachers).has(DAN), 'active teachers kept (Dan Bailey too)');
ok(!ids(j.abfLeaders).has(JOSH_L) && ids(j.abfLeaders).has(KURT), 'inactive leader dropped, active kept');
ok(!j.teachers.some(t => 'Phone' in t.fields || 'Email' in t.fields), 'no phones or emails');

ok(!ids(j.courses).has('recCMARYMARTHA000'), 'Mary and Martha (inactive teacher only) dropped');
ok(ids(j.courses).has('recCECCLES0000000') && ids(j.courses).has('recCUNLINKED00000'), 'other courses kept, unlinked course kept');
ok(!ids(j.availability).has('recAVJOSH00000000') && ids(j.availability).has('recAVANDREW00000'), 'only the inactive teacher\'s availability dropped');

ok(!ids(j.requests).has('recRQTOJOSH000000'), 'request to the inactive teacher dropped');
const byJosh = find(j.requests, 'recRQBYJOSH000000');
ok(byJosh, 'booking by the inactive leader with an active teacher kept');
ok(byJosh.fields['Requesting Leader'].length === 0, 'its Requesting Leader link stripped');
ok(byJosh.fields['Leader Name'].length === 0, 'its leader-name lookup stripped');
ok(byJosh.fields.Teacher[0] === ANDREW && byJosh.fields['Requested Sundays'].length === 2 && byJosh.fields.Status === 'Accepted',
  'its teacher, Sundays and status intact');
ok(find(j.requests, 'recRQDAN000000000').fields.Teacher[0] === DAN, 'Dan Bailey request untouched');
ok(!j.requests.some(q => 'Leader Message' in q.fields), 'request messages still stripped for anonymous');

const mosaic = find(j.abfClasses, MOSAIC);
ok(mosaic.fields.Leaders === 'Kurt Zimmerman, Lauren Timmins', 'class Leaders text loses the inactive name');
ok(mosaic.fields['ABF Leaders'].join() === KURT && mosaic.fields.Teachers.join() === ANDREW, 'class reverse links lose inactive ids');
ok(find(j.sundays, S1).fields.Availability.join() === 'recAVANDREW00000', 'Sunday reverse link loses the dropped availability row');

// Feedback forms: every one kept, titles kept, inactive teacher links gone.
const forms = Object.fromEntries(j.feedbackForms.map(f => [f.fields.Slug, f]));
ok(['11403', '30334', '53399', '29218', '77467'].every(s => forms[s]), 'all feedback forms kept (closed ones still resolve by slug)');
ok(forms['11403'].fields.Title === 'Kurt & Josh--Habits the Build People', '11403 title kept');
ok(forms['11403'].fields.Teacher.join() === DAN && forms['11403'].fields['Teacher Name'].join() === 'Dan Bailey',
  '11403 keeps Dan, loses Joshua (link and lookup)');
ok(forms['11403'].fields['Closes At'], '11403 keeps Closes At, so the page says closed');
ok(forms['30334'].fields.Teacher.length === 0 && forms['30334'].fields.Template[0] === TPL_STD, '30334 kept, teacher link removed');
ok(forms['53399'].fields.Teacher.length === 0 && forms['53399'].fields['Teacher Name'].length === 0, 'WBF Collective: Linsey link and name removed');
ok(forms['53399'].fields.Template[0] === TPL_COL && forms['29218'].fields.Template[0] === TPL_STW, 'WBF forms keep their templates');
ok(forms['77467'].fields.Teacher[0] === ANDREW, 'active teacher form untouched');
const tpls = Object.fromEntries(j.feedbackTemplates.map(t => [t.id, t]));
ok(JSON.parse(tpls[TPL_COL].fields.Questions).length === 2 && tpls[TPL_STW], 'WBF templates present with questions');
ok(j.feedbackResponses.length === 0, 'no responses for anonymous');

// Nothing in the public payload names or links an inactive person.
const raw = JSON.stringify(j);
ok(!PERSON_IDS.some(id => raw.includes(id)), 'no inactive person id anywhere in the public feed');
ok(!/Joshua Bailey|"Josh Bailey"|Linsey Smoker/.test(raw.replace(/Kurt & Josh--Habits the Build People/, '')),
  'no inactive person name anywhere (besides the 11403 title)');

// ── 2. Cache returns the scrubbed copy ─────────────────────────────────
({ r, j } = await boot());
ok(r.headers.get('x-abf-cache') === 'hit', 'second anonymous call is a cache hit');
ok(!ids(j.teachers).has(JOSH_T) && !ids(j.abfLeaders).has(JOSH_L), 'cached payload is scrubbed');
ok(kv.m.has('boot:anon:v2') && !kv.m.has('boot:anon:v1'), 'cache key bumped to v2');

// ── 3. Gate token = public feed ────────────────────────────────────────
let jr = await (await post('/api/gate', { password: 'gatepw' })).json();
ok(jr.ok && jr.gateToken, 'gate token issued');
({ r, j } = await boot(jr.gateToken));
ok(!ids(j.teachers).has(JOSH_T) && !ids(j.abfLeaders).has(JOSH_L) && !ids(j.courses).has('recCMARYMARTHA000'),
  'gate token gets the scrubbed feed');

// ── 4. Signed-in person and admin keep the full feed ───────────────────
jr = await (await post('/api/signin', { role: 'teacher', id: ANDREW, pin: '1111' })).json();
ok(jr.ok && jr.token, 'active teacher signs in');
({ r, j } = await boot(jr.token));
ok(r.headers.get('x-abf-cache') === 'bypass', 'signed-in bootstrap is not cached');
ok(ids(j.teachers).has(JOSH_T) && ids(j.abfLeaders).has(JOSH_L), 'signed-in feed keeps inactive people');
ok(find(j.requests, 'recRQBYJOSH000000').fields['Requesting Leader'][0] === JOSH_L, 'signed-in request history keeps the leader link');
ok(ids(j.courses).has('recCMARYMARTHA000'), 'signed-in feed keeps the course (catalog hides it client side)');

jr = await (await post('/api/admin', { pin: '9876' })).json();
ok(jr.ok && jr.token, 'admin token issued');
({ r, j } = await boot(jr.token));
ok(ids(j.teachers).has(LINSEY) && find(j.feedbackForms, WBF_COL).fields.Teacher[0] === LINSEY,
  'admin feed keeps Linsey and her WBF form link');
ok(j.feedbackResponses.length === 1, 'admin still gets responses');

// ── 5. WBF results endpoint unchanged ──────────────────────────────────
r = await post('/api/survey/fbresults', { group: 'wbf', password: 'wbfpw' });
jr = await r.json();
ok(r.status === 200 && jr.ok, 'fbresults works with the WBF password');
ok(jr.forms.map(f => f.slug).sort().join() === '29218,53399', 'fbresults returns both WBF forms');
ok(jr.forms.find(f => f.slug === '53399').template.questions.length === 2, 'fbresults includes WBF template questions');
ok(jr.responses.length === 1, 'fbresults returns the WBF response');

// ── 6. Pure function edge cases ────────────────────────────────────────
const same = { teachers: [{ id: ANDREW, fields: { Name: 'A', Active: true } }], abfLeaders: [] };
ok(api.scrubInactivePeople(same) === same, 'no inactive people: payload returned as is');
const shared = api.scrubInactivePeople({
  teachers: [{ id: DAN, fields: { Name: 'Pat Doe', Active: true } }],
  abfLeaders: [{ id: JOSH_L, fields: { Name: 'Pat Doe', Active: false } }],
  feedbackForms: [{ id: 'recX', fields: { 'Teacher Name': ['Pat Doe'], Teacher: [DAN] } }],
  abfClasses: [{ id: MOSAIC, fields: { Leaders: 'Pat Doe & Kim Roe' } }],
});
ok(shared.feedbackForms[0].fields['Teacher Name'][0] === 'Pat Doe', 'a name shared with an active person is kept');
ok(shared.abfClasses[0].fields.Leaders === 'Pat Doe & Kim Roe', 'Leaders text unchanged when no inactive-only name matches');

console.log(`public-feed: ${pass} checks passed`);
