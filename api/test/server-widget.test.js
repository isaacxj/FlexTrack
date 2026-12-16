/* The Home Screen widget token and GET /api/widget/heatmap, against the real server.js in a child
   (the harness of server-nudge-check.test.js). The token is the widget's alone: it reads that one
   route, no session is needed there and none is taken, and nothing else answers to it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const ORIGIN = 'http://localhost:8080';
const mintSession = (uid, sv = 0) => {
  const payload = `${uid}:${Date.now() + 86400000}:${sv}`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const ANA = 'u_ana', BEA = 'u_bea';
const today = new Date().toISOString().slice(0, 10);
const state = {
  _rev: 3, unit: 'kg', accent: 'orange', heatmapMetric: 'time',
  routines: [{ id: 'push', name: 'Push Day', ex: [{ id: 'bench', sets: 3, w: 100 }] }],
  week: { 0: 'push', 1: 'push', 2: 'push', 3: 'push', 4: 'push', 5: 'push', 6: 'push' }, dayPlan: {},
  workouts: [{ id: 'w1', d: today, start: Date.now() - 3600000, end: Date.now(), routineIds: ['push'], name: 'Secret session', vol: 2500, entries: [{ id: 'bench', sets: [{ w: 100, r: 5, done: true }] }] }],
  bodyweight: [{ d: today, w: 81.5 }],
  reminder: { on: true, time: '08:00', tz: 'Europe/Zurich' },
};

async function startServer(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-widget-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: [{ id: ANA, name: 'Ana', created: now }, { id: BEA, name: 'Bea', created: now }], creds: [], subs: [], invites: [],
  }));
  fs.writeFileSync(path.join(dataDir, `state-${ANA}.json`), JSON.stringify(state));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN, RP_ID: 'localhost' },
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const api = `http://127.0.0.1:${await boundPort(child, () => h.log)}`;
  h.call = async (method, route, headers = {}, body) => {
    const r = await fetch(api + route, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, text, data };
  };
  h.session = uid => ({ Authorization: `Bearer ${mintSession(uid)}` });
  h.widget = tok => h.call('GET', `/api/widget/heatmap?today=${today}`, tok == null ? {} : { Authorization: `Bearer ${tok}` });
  h.newToken = async (uid = ANA) => {
    const r = await h.call('POST', '/api/account/widget-token', h.session(uid));
    assert.equal(r.status, 200, r.text);
    return r.data.token;
  };
  return h;
}

test('a token made from a session reads the widget, and db.json keeps only its hash', async t => {
  const h = await startServer(t);
  assert.deepEqual((await h.call('GET', '/api/account/widget-token', h.session(ANA))).data, { token: null });
  const token = await h.newToken();
  assert.match(token, /^ftw_[A-Za-z0-9_-]{43}$/);
  const db = fs.readFileSync(path.join(h.dataDir, 'db.json'), 'utf8');
  assert.ok(!db.includes(token) && !db.includes(token.slice(4)), 'the token itself is never stored');
  assert.ok(db.includes(crypto.createHash('sha256').update(token).digest('hex')));

  const r = await h.widget(token);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.today, today);
  assert.equal(r.data.levels.length, 182);
  assert.equal(r.data.plan, 'Push Day');
  assert.equal(r.data.accent, '#ff9f0a');
  assert.deepEqual(r.data.week, { done: 1, planned: 7 });
  assert.ok(r.data.streak >= 1);
  const status = (await h.call('GET', '/api/account/widget-token', h.session(ANA))).data.token;
  assert.ok(status.created && status.lastUsed, 'Settings can say when it was made and last read');
});

test('returns the widget’s fields and nothing else of the profile', async t => {
  const h = await startServer(t);
  const r = await h.widget(await h.newToken());
  assert.deepEqual(Object.keys(r.data).sort(), ['accent', 'from', 'levels', 'metric', 'plan', 'streak', 'today', 'v', 'week', 'weekStart']);
  assert.doesNotMatch(r.text, /Secret|bench|81\.5|Zurich|Ana|u_ana|ftw_/);
  assert.ok(r.data.levels.every(l => Number.isInteger(l) && l >= 0 && l <= 4));
});

test('a missing, wrong or made-up token gets 401, and a session is not taken instead', async t => {
  const h = await startServer(t);
  const token = await h.newToken();
  for (const bad of [null, 'ftw_' + 'A'.repeat(43), token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'), token.slice(4), 'nonsense']) {
    const r = await h.widget(bad);
    assert.equal(r.status, 401, String(bad));
    assert.equal(r.data.code, 'widget-token');
  }
  // A signed-in session, as a bearer or a cookie, is not a widget token.
  assert.equal((await h.call('GET', '/api/widget/heatmap', h.session(ANA))).status, 401);
  assert.equal((await h.call('GET', '/api/widget/heatmap', { Cookie: `gymsid=${mintSession(ANA)}` })).status, 401);
});

test('the token reads nothing but the widget: not the data, not the account, no writes', async t => {
  const h = await startServer(t);
  const auth = { Authorization: `Bearer ${await h.newToken()}` };
  assert.equal((await h.call('GET', '/api/data', auth)).status, 401);
  assert.equal((await h.call('GET', '/api/data/rev', auth)).status, 401);
  assert.equal((await h.call('GET', '/api/me', auth)).status, 401);
  assert.equal((await h.call('GET', '/api/account/widget-token', auth)).status, 401);
  assert.equal((await h.call('POST', '/api/account/widget-token', auth)).status, 401);
  assert.equal((await h.call('DELETE', '/api/account/widget-token', auth)).status, 401);
  assert.equal((await h.call('PUT', '/api/data', auth, { state: { workouts: [] } })).status, 401);
  assert.equal((await h.call('GET', `/api/nudge-check?date=${today}`, auth)).status, 401);
});

test('revoked, replaced or signed out everywhere: the old token stops working', async t => {
  const h = await startServer(t);
  const first = await h.newToken();
  const second = await h.newToken();
  assert.equal((await h.widget(first)).status, 401, 'a new token replaces the old one');
  assert.equal((await h.widget(second)).status, 200);

  assert.equal((await h.call('DELETE', '/api/account/widget-token', h.session(ANA))).status, 200);
  assert.equal((await h.widget(second)).status, 401, 'revoked');
  assert.deepEqual((await h.call('GET', '/api/account/widget-token', h.session(ANA))).data, { token: null });

  const third = await h.newToken();
  assert.equal((await h.widget(third)).status, 200);
  assert.equal((await h.call('POST', '/api/logout/all', h.session(ANA))).status, 200);
  assert.equal((await h.widget(third)).status, 401, 'sign out everywhere ends it too');
});

test('each profile’s token reads its own profile', async t => {
  const h = await startServer(t);
  const bea = await h.newToken(BEA);
  const r = await h.widget(bea);
  assert.equal(r.status, 200);
  assert.equal(r.data.plan, null);
  assert.ok(r.data.levels.every(l => l === 0));
  assert.equal(r.data.streak, 0);
});

test('managing the token needs a session, and a browser needs the right origin', async t => {
  const h = await startServer(t);
  assert.equal((await h.call('GET', '/api/account/widget-token')).status, 401);
  assert.equal((await h.call('POST', '/api/account/widget-token')).status, 401);
  const cookie = { Cookie: `gymsid=${mintSession(ANA)}` };
  assert.equal((await h.call('POST', '/api/account/widget-token', { ...cookie, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await h.call('POST', '/api/account/widget-token', { ...cookie, Origin: ORIGIN })).status, 200);
});

test('lightly rate-limited per address', async t => {
  const h = await startServer(t);
  const token = await h.newToken();
  const answers = [];
  for (let i = 0; i < 31; i++) answers.push((await h.widget(token)).status);
  assert.deepEqual([...new Set(answers.slice(0, 30))], [200]);
  assert.equal(answers[30], 429);
});
