/* The follow-up reminder and the streak guard, end to end through the real reminder tick
   (server.js in a child, REMINDER_TICK_MS shortened). As in server-nudge.test.js, each test picks
   the zone where the hour it needs is now, so nothing depends on the server's own clock.
   streak.test.js covers the streak rules; push-messages.test.js the text. */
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
const UID = 'u_follow_1';
const sub = { userId: UID, endpoint: 'https://localhost/x', keys: { p256dh: 'p', auth: 'a' }, created: new Date().toISOString() };

async function startServer(t, user = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-follow-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  const users = [{ id: UID, name: 'One', created: new Date().toISOString(), ...user }];
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users, creds: [], subs: [sub], invites: [] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', REMINDER_TICK_MS: '200' }
  });
  const h = { dataDir, child, log: '' };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  h.port = await boundPort(child, () => h.log);
  h.write = state => fs.writeFileSync(path.join(dataDir, 'state-' + UID + '.json'), JSON.stringify(state));
  h.db = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8'));
  return h;
}

function zoneAt(hour) {
  let off = (hour - new Date().getUTCHours() + 48) % 24;
  if (off > 14) off -= 24;
  return off === 0 ? 'UTC' : off > 0 ? `Etc/GMT-${off}` : `Etc/GMT+${-off}`;
}
const fmt = (tz, opts) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, ...opts }).format(new Date());
const dateIn = tz => fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit' });
const hhmmIn = tz => fmt(tz, { hour: '2-digit', minute: '2-digit', hour12: false }).replace(/^24/, '00');
const minus = (hhmm, min) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (h * 60 + m - min + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};
const shift = (iso, days) => new Date(Date.parse(iso + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const count = (log, what) => (log.match(new RegExp(what, 'g')) || []).length;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(pred, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !pred()) await wait(100);
}

const routines = [{ id: 'r1', name: 'Push Day', emoji: 'barbell', ex: [{ id: '0025' }] }];
const everyDay = { 0: 'r1', 1: 'r1', 2: 'r1', 3: 'r1', 4: 'r1', 5: 'r1', 6: 'r1' };

test('follow-up: once, three hours after a reminder that went out, while nothing is logged', async t => {
  const tz = zoneAt(14);
  const today = dateIn(tz);
  const state = over => ({
    reminder: { on: true, time: minus(hhmmIn(tz), 180), tz, followUp: true, streak: false },
    routines, week: everyDay, workouts: [], ...over,
  });

  // the reminder never went out today: nothing to follow up
  const quiet = await startServer(t);
  quiet.write(state());
  await wait(1000);
  assert.equal(count(quiet.log, 'follow-up firing'), 0, quiet.log);

  // switched off, or already trained: silent
  const h = await startServer(t, { lastReminder: today });
  h.write(state({ reminder: { on: true, time: minus(hhmmIn(tz), 180), tz, followUp: false, streak: false } }));
  await wait(800);
  h.write(state({ workouts: [{ id: 'w', d: today, routineId: 'r1' }] }));
  await wait(800);
  assert.equal(count(h.log, 'follow-up firing'), 0, h.log);

  // reminder sent, three hours on, nothing logged: once
  const go = await startServer(t, { lastReminder: today });
  go.write(state());
  await until(() => count(go.log, 'follow-up firing') > 0);
  await wait(1000);
  assert.equal(count(go.log, `follow-up firing ${UID} r1`), 1, go.log);
  assert.equal(go.db().users[0].lastFollowUp, today);
});

test('follow-up: never after 21:30, never on a day the nudge already spoke', async t => {
  const late = zoneAt(22);
  const h = await startServer(t, { lastReminder: dateIn(late) });
  h.write({ reminder: { on: true, time: minus(hhmmIn(late), 180), tz: late, followUp: true, streak: false }, routines, week: everyDay, workouts: [] });
  await wait(1000);
  assert.equal(count(h.log, 'follow-up firing'), 0, h.log);

  const tz = zoneAt(14);
  const n = await startServer(t, { lastReminder: dateIn(tz), lastNudge: dateIn(tz) });
  n.write({ reminder: { on: true, time: minus(hhmmIn(tz), 180), tz, followUp: true, streak: false }, routines, week: everyDay, workouts: [] });
  await wait(1000);
  assert.equal(count(n.log, 'follow-up firing'), 0, n.log);
});

test('streak guard: silent with nothing at stake or when switched off', async t => {
  const tz = zoneAt(19);
  const today = dateIn(tz);
  const h = await startServer(t);
  const base = { reminder: { on: true, time: '08:00', tz }, routines, week: {} };
  for (const [name, state] of [
    ['no streak', { ...base, workouts: [] }],
    ['trained this week already', { ...base, workouts: [{ id: 'a', d: shift(today, -7) }, { id: 'b', d: today }] }],
    ['switched off', { ...base, reminder: { ...base.reminder, streak: false }, workouts: [{ id: 'a', d: shift(today, -7) }] }],
    ['sick today', { ...base, dayNotes: { [today]: { tag: 'sick' } }, workouts: [{ id: 'a', d: shift(today, -7) }] }],
  ]) {
    h.write(state);
    await wait(700);
    assert.equal(count(h.log, 'streak guard firing'), 0, `${name}:\n${h.log}`);
  }
});

test('streak guard: fires once on the last day of a week with no workout yet', async t => {
  const tz = zoneAt(19);
  const today = dateIn(tz);
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  // Pick the week start that makes today the last day of the week: Saturday ends a Sunday-start
  // week and Sunday a Monday-start one. Any other day cannot be a last day, so the case is moot.
  const weekStart = weekday === 6 ? 0 : weekday === 0 ? 1 : null;
  if (weekStart === null) { t.skip(`today (${today}) is neither a Saturday nor a Sunday there`); return; }
  const h = await startServer(t);
  h.write({ weekStart, reminder: { on: true, time: '08:00', tz }, routines, week: {}, workouts: [{ id: 'a', d: shift(today, -7) }, { id: 'b', d: shift(today, -14) }] });
  await until(() => count(h.log, 'streak guard firing') > 0);
  await wait(1000);
  assert.equal(count(h.log, `streak guard firing ${UID} 2`), 1, h.log);
  assert.equal(h.db().users[0].lastStreak, today);
});
