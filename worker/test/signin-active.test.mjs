// Local checks for sign-in hardening (2026-12-08). No network: fetch is
// mocked and KV is an in-memory Map.
//
//   node worker/test/signin-active.test.mjs
//
// Covers:
//   - POST /api/signin rejects an inactive person (401, "not active") before
//     the PIN is compared, and still signs in an active person.
//   - Admin sign-in-as still works for an inactive person.
//   - KV key revoked:<id> turns a person session into anonymous; admin tokens
//     ignore it; a KV error fails open.
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const api = await import(pathToFileURL(join(here, '..', 'src', 'api.js')).href);

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

const ACTIVE_ID = 'recAAAAAAAAAAAAAA';
const INACTIVE_ID = 'recIIIIIIIIIIIIII';
const records = {
  [ACTIVE_ID]: { id: ACTIVE_ID, fields: { Name: 'Active Person', Active: true, Phone: '717-555-1234' } },
  [INACTIVE_ID]: { id: INACTIVE_ID, fields: { Name: 'Gone Person', Phone: '717-555-9999' } },
};

globalThis.fetch = async (url) => {
  const u = String(url);
  for (const id of Object.keys(records)) {
    if (u.includes('/' + id)) return new Response(JSON.stringify(records[id]), { status: 200 });
  }
  if (u.includes('tblU0XGRCrWQJBPH6')) {
    return new Response(JSON.stringify({ records: [] }), { status: 200 });
  }
  return new Response(JSON.stringify({ records: [] }), { status: 200 });
};

function memKV() {
  const m = new Map();
  return {
    m,
    get: async k => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => { m.set(k, v); },
    delete: async k => { m.delete(k); },
  };
}

const kv = memKV();
const env = { AIRTABLE_BASE_ID: 'appTEST', AIRTABLE_TOKEN: 'tok', SESSION_SECRET: 's', RATE: kv };

const signin = (body, token, e = env) => api.handleApi(new Request('https://w.example/api/signin', {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: JSON.stringify(body),
}), e);
const boot = (token, e = env) => api.handleApi(new Request('https://w.example/api/bootstrap', {
  headers: token ? { Authorization: 'Bearer ' + token } : {},
}), e);

// Inactive person: 401 with the generic message, even with the right PIN.
let r = await signin({ role: 'teacher', id: INACTIVE_ID, pin: '9999' });
let j = await r.json();
ok(r.status === 401, 'inactive sign-in is 401');
ok(/not active/i.test(j.error || ''), 'inactive message');
ok(!j.token, 'no token for inactive');

// Active person, right PIN: signs in.
r = await signin({ role: 'teacher', id: ACTIVE_ID, pin: '1234' });
j = await r.json();
ok(r.status === 200 && j.token, 'active sign-in works');
const personToken = j.token;

// Active person, wrong PIN: still the PIN message.
r = await signin({ role: 'teacher', id: ACTIVE_ID, pin: '0000' });
j = await r.json();
ok(r.status === 401 && /PIN/.test(j.error), 'wrong PIN message unchanged');

// Admin sign-in-as still works for an inactive person. Build an admin token by
// mocking the admin PIN hash setting.
const pinHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('4321')))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url).includes('tblU0XGRCrWQJBPH6')) {
    return new Response(JSON.stringify({ records: [{ id: 'recS', fields: { Key: 'adminPinHash', Value: pinHash } }] }), { status: 200 });
  }
  return realFetch(url, opts);
};
r = await api.handleApi(new Request('https://w.example/api/admin', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: '4321' }),
}), env);
const adminToken = (await r.json()).token;
ok(!!adminToken, 'admin token issued');
r = await signin({ role: 'teacher', id: INACTIVE_ID }, adminToken);
j = await r.json();
ok(r.status === 200 && j.token, 'admin sign-in-as inactive still works');
const adminAsToken = j.token;

// Revocation: before the key, a person token is a signed-in bootstrap.
r = await boot(personToken);
ok(r.headers.get('x-abf-cache') === 'bypass', 'person token signed in before revoke');

kv.m.set('revoked:' + ACTIVE_ID, '1');
kv.m.delete('boot:anon:v2');
r = await boot(personToken);
ok(r.headers.get('x-abf-cache') !== 'bypass', 'revoked person token treated as anonymous');

// Admin tokens ignore revocation keys.
kv.m.set('revoked:' + INACTIVE_ID, '1');
r = await boot(adminAsToken);
ok(r.headers.get('x-abf-cache') === 'bypass', 'admin sign-in-as token not revoked');
r = await boot(adminToken);
ok(r.headers.get('x-abf-cache') === 'bypass', 'admin token unaffected');

// KV error fails open.
const badEnv = { ...env, RATE: { get: async () => { throw new Error('kv down'); }, put: async () => {}, delete: async () => {} } };
r = await boot(personToken, badEnv);
ok(r.headers.get('x-abf-cache') === 'bypass', 'KV error fails open');

// No KV bound: still works.
r = await boot(personToken, { ...env, RATE: undefined });
ok(r.headers.get('x-abf-cache') === 'bypass', 'no KV binding: session kept');

console.log(`signin-active: ${pass} checks passed`);
