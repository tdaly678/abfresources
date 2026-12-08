// Local checks for keeping repo notes and internal files off the public site
// (2026-12-08). No network.
//
//   node worker/test/site-guard.test.mjs
//
// Covers:
//   - .assetsignore (gitignore syntax, checked with git's own matcher) skips
//     every internal tracked file and keeps every page and asset the site
//     needs. Every tracked file must be in one of the two lists below, so a
//     new file forces a decision here.
//   - site-guard.js answers 404 for internal paths and hands everything else
//     to env.ASSETS.
//   - Every wrangler.jsonc run_worker_first pattern is one the guard blocks;
//     the /feedback tab URLs are excluded and not blocked; no _redirects
//     route is blocked.
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ── 1. .assetsignore vs every tracked file ─────────────────────────────
const PUBLIC = [
  /^index\.html$/, /^404\.html$/, /^cbsetup\.html$/, /^_redirects$/, /^robots\.txt$/, /^sitemap\.xml$/,
  /^(25125|29218|30334report|53399|64270|87548)\/index\.html$/,
  /^(bri|corebeliefs-questions|corebeliefs-questions\/results|fieldsurvey|fieldsurveyresults|preaching|preachingprepsurvey|preachingprepsurveyresults|wbf|wbf\/collective|wbf\/studytheword|wbfresults)\/index\.html$/,
  /^[^/]+\.pdf$/, /^slides\/[^/]+\.pdf$/, /^photos\/.+\.jpg$/,
];
const INTERNAL = [
  /\.md$/, /\.py$/, /\.json$/, /\.jsonc$/, /^worker\//, /^feedback\//, /^walkthroughs\//,
  /^\.gitignore$/, /^\.assetsignore$/, /^site-guard\.js$/,
];
const tracked = execFileSync('git', ['-C', root, 'ls-files'], { encoding: 'utf8' })
  .split('\n').filter(Boolean);
// Include the files this change adds even before they are committed.
for (const f of ['.assetsignore', 'site-guard.js']) if (!tracked.includes(f)) tracked.push(f);
// Untracked scratch that has shown up in the working tree before.
const scratch = ['.tmp-chickfila-sermon-only.txt', '.wrangler/state/x', 'feedback/mockup_class_standard_report.html',
  'feedback/EMAIL_AUTOMATIONS_HANDOFF.md', 'ABF Class Rosters.xlsx', '.DS_Store'];

const dir = mkdtempSync(join(tmpdir(), 'abf-assetsignore-'));
execFileSync('git', ['init', '-q', dir]);
copyFileSync(join(root, '.assetsignore'), join(dir, '.gitignore'));
const all = [...tracked, ...scratch];
let ignoredOut = '';
try {
  ignoredOut = execFileSync('git', ['-C', dir, 'check-ignore', '--no-index', '--stdin'],
    { input: all.join('\n') + '\n', encoding: 'utf8' });
} catch (e) { ignoredOut = e.stdout || ''; } // exit 1 = some paths not ignored
const ignored = new Set(ignoredOut.split('\n').filter(Boolean));

for (const f of tracked) {
  const isPub = PUBLIC.some(re => re.test(f));
  const isInt = INTERNAL.some(re => re.test(f));
  ok(isPub !== isInt, `classified exactly once: ${f}`);
  if (isPub) ok(!ignored.has(f), `published: ${f}`);
  else ok(ignored.has(f), `not uploaded: ${f}`);
}
for (const f of scratch) ok(ignored.has(f), `scratch not uploaded: ${f}`);

// ── 2. site-guard.js ───────────────────────────────────────────────────
const guard = await import(pathToFileURL(join(root, 'site-guard.js')).href);
const BLOCK = ['/CLAUDE.md', '/claude.md', '/SCHEDULING_TOOL_AIRTABLE_SETUP.md', '/TODO_TOMORROW.md',
  '/worker/README.md', '/worker/src/index.js', '/worker/src/api.js', '/worker/wrangler.toml',
  '/feedback/README.md', '/feedback/templates_export.json', '/feedback/seed_templates.py',
  '/feedback/mockup_class_standard_report.html', '/walkthroughs/INDEX.md', '/wrangler.jsonc',
  '/bri/ROCK_TICKETS_SETUP.md', '/fieldsurvey/README.md', '/.gitignore', '/.assetsignore',
  '/.git/config', '/site-guard.js', '/CLAUDE%2Emd', '//worker/src/index.js', '/.tmp-notes.txt'];
const ALLOW = ['/', '/index.html', '/404.html', '/12345', '/feedback', '/feedback/', '/wbf', '/wbf/',
  '/wbf/collective/', '/wbfresults/', '/30334report/', '/robots.txt', '/sitemap.xml',
  '/facility-map.pdf', '/slides/joshua-week-01.pdf', '/photos/facility-map-thumb.jpg', '/lefcu/structure',
  '/Equipped_Training_Structure_Study_Packet.pdf', '/cbsetup.html', '/?f=11403'];
for (const p of BLOCK) ok(guard.isBlockedPath(p), `guard blocks ${p}`);
for (const p of ALLOW) ok(!guard.isBlockedPath(new URL('https://x' + p).pathname), `guard allows ${p}`);

let assetCalls = 0;
const env = { ASSETS: { fetch: async () => { assetCalls++; return new Response('asset', { status: 200 }); } } };
let r = await guard.default.fetch(new Request('https://www.abfresources.com/CLAUDE.md'), env);
ok(r.status === 404 && assetCalls === 0, 'blocked path is 404 without touching assets');
r = await guard.default.fetch(new Request('https://www.abfresources.com/feedback/'), env);
ok(r.status === 200 && assetCalls === 1, 'other paths go to assets');

// ── 3. wrangler.jsonc patterns agree with the guard ────────────────────
const cfgText = readFileSync(join(root, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
const cfg = JSON.parse(cfgText);
ok(cfg.main === './public/site-guard.js' && cfg.assets.binding === 'ASSETS', 'main + ASSETS binding set');
ok(cfg.assets.not_found_handling === '404-page' && cfg.assets.directory === './public', '404-page and ./public kept');
const pats = cfg.assets.run_worker_first;
ok(Array.isArray(pats) && pats.length <= 100, 'run_worker_first is a short list');
for (const p of pats) {
  if (p.startsWith('!')) {
    ok(!guard.isBlockedPath(p.slice(1)), `negated pattern stays public: ${p}`);
  } else {
    ok(guard.isBlockedPath(p.replace(/\*$/, 'x.html')), `pattern is blocked by the guard: ${p}`);
  }
}
const redirects = readFileSync(join(root, '_redirects'), 'utf8').split('\n')
  .map(l => l.trim()).filter(l => l && !l.startsWith('#')).flatMap(l => l.split(/\s+/).slice(0, 2));
for (const p of redirects) ok(!guard.isBlockedPath(p), `_redirects route not blocked: ${p}`);

console.log(`site-guard: ${pass} checks passed`);
