// Floating coach week — the "what's next" rule for web-push reminders. Hand-copied (not
// imported) from frontend/src/lib/queue.js / lib/history.js: the same rules on both sides, kept
// as a tiny standalone module here (rather than inline in server.js) so it can be unit-tested
// without booting the whole server. `S.queue` is written by a planner — any API client that PUTs
// state with a queue (a coaching agent, a script) — or by the frontend's own rotation feature
// (marked by `rotationId`; see frontend/src/lib/rotation.js). Three rules live here:
//
// DONE RULE (shared with the frontend, and the rule a planner has to mirror): a queue session
// counts as done once a finished workout on its routine exists, started at/after the queue was
// applied (`S.queue.since`) — or a "past workout" logged with an early clock but DATED inside the
// week (on or after `startsOn`) whose merged name (`'A + B'`) names the routine under its current
// title. The date bound keeps a past week's workout, which a planner's reused ids and names can
// make look identical, from counting. Only finished workouts (`S.workouts`) count; an in-progress
// session never does. Missed sets are the planner's business, not the queue's. A queue with
// `strict: true` (the app's "Start new pass") drops the dated name clause: only a workout started
// at/after `since` counts, so a session logged earlier that day stays the old pass's.
//
// NEXT RULE (shared with the frontend): once `startsOn` is reached, the day's session is the
// first not-done one in slot order — unless pins say otherwise.
//
// PINS (shared with the frontend; a planner need not read them — `dayPlan` is the athlete's): the
// day sheet can give a session a day by writing the per-date override that already exists,
// `S.dayPlan[iso] = <queue routine id>`; nothing new is stored. An active pin is a dayPlan entry
// dated today or later that names a session still to do. On its day the pinned session is the
// day's session, ahead of the floating order; on every other day from today on the floating rule
// skips it. A pin on a past day is stale (the session floats again), and a pin on a done session
// is fulfilled (`pinState === 'done'`) and reads as no override at all. Pins change which session
// is NEXT, never what counts as DONE, so the tally a planner reads is untouched.
function routineIdsOf(w) {
  return Array.isArray(w.routineIds) ? w.routineIds : (w.routineId ? [w.routineId] : []);
}
function nameParts(w) {
  return String(w.name || '').split(' + ');
}
// The reminder tick runs everything below every ten seconds for each profile with a reminder on,
// over whatever its state file holds: a queue, routines and workouts of any length a 5 MB PUT
// allows. So each function reads each list once and looks things up in Sets, never walking one
// list inside a walk of another. The nested walks (indexOf inside filter, the workouts once per
// session, the routines once per weekday entry) held the event loop for minutes on a crafted
// file, and every other user's requests and reminders waited behind it.
//
// The sessions of `q` that count as done under the DONE RULE, in one pass over the workouts. A
// session's name is that of the first routine with its id, as the rule reads it. The pass stops
// once every session is done.
function doneIds(S, q) {
  const want = new Set(q.ids), names = new Map(), done = new Set();
  for (const r of S.routines || []) if (want.has(r?.id) && !names.has(r.id)) names.set(r.id, r.name);
  for (const w of S.workouts || []) {
    if (done.size === want.size) break;
    const ids = routineIdsOf(w);
    const byClock = (w.start ?? 0) >= S.queue.since;
    const byName = S.queue.strict !== true && String(w.d || '') >= q.startsOn;
    if (!byClock && !byName) continue;
    let parts;
    for (const id of ids) {
      if (!want.has(id) || done.has(id)) continue;
      if (byClock || (parts ??= nameParts(w)).includes(names.get(id))) done.add(id);
    }
  }
  return done;
}
// The calendar date of an instant where the USER is. The frontend's fallback for a missing
// startsOn is the device's local date of the apply; the closest thing here is the zone the
// reminder already fires by (S.reminder.tz), so the two copies name the same day. UTC when the
// zone is unset or invalid (Intl throws on an unknown zone).
function dayIn(ms, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
    const g = t => parts.find(x => x.type === t)?.value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch { return new Date(ms).toISOString().slice(0, 10); }
}
// Tolerant reader, as in the frontend: a missing or malformed queue reads as none. A missing
// startsOn means active since the day of the apply (dayIn above); a session whose routine was
// deleted is dropped from the week (the frontend's queue.js does the same — it could never be
// started or logged).
function queueOf(S) {
  const q = S.queue;
  if (!q || typeof q !== 'object' || !Array.isArray(q.ids)) return null;
  const startsOn = typeof q.startsOn === 'string' ? q.startsOn : dayIn(q.since || 0, S.reminder?.tz);
  // First valid occurrence of each id — the same normalization as the frontend's queueOf.
  const known = new Set((S.routines || []).map(r => r?.id));
  const ids = [...new Set(q.ids)].filter(id => known.has(id));
  if (!ids.length) return null;
  return { ids, startsOn };
}
// The reminder tick only ever asks "what's next right now" — there is no separate "today" to
// preview a different date against, so `today` in the spec's `next(iso, today)` is just `iso`.
// That collapses `iso === max(today, startsOn)` to the equivalent, simpler `iso >= startsOn`, and
// "pins dated today or later" to "pins dated `iso` or later".
function queueNext(S, iso) {
  const q = queueOf(S);
  if (!q || iso < q.startsOn) return null;
  const done = doneIds(S, q);
  const remaining = q.ids.filter(id => !done.has(id));
  const open = new Set(remaining);
  const pins = Object.entries(S.dayPlan || {}).filter(([d, id]) => d >= iso && open.has(id));
  const here = pins.find(([d]) => d === iso);
  if (here) return here[1];
  const pinned = new Set(pins.map(([, id]) => id));
  return remaining.find(id => !pinned.has(id)) ?? null;
}

// What a per-date override pointing at `id` means for the queue: 'open' — a pin on a session
// still to do (its day's session, skipped elsewhere); 'done' — a fulfilled pin, to be read as no
// override; null — not a queue session (no queue, a malformed one, a routine override, 'rest', a
// deleted routine), so the plain override rules apply.
export function pinState(S, id) {
  const q = queueOf(S);
  if (!q || !id || !q.ids.includes(id)) return null;
  return doneIds(S, q).has(id) ? 'done' : 'open';
}

// A weekday can hold a routine-id list (combine routines); the reminder only needs the first.
// The `?.` on each routine entry is this copy's own: it reads whatever is on disk, including a
// file written before PUT /api/data dropped null entries.
// Per-date overrides: 'rest' -> null; a pin on an open queue session -> that session; a pin on a
// done one is fulfilled and ignored; an explicit routine id -> that id. Otherwise a live queue's
// next session wins over the plain weekday assignment, falling back to the weekday only once the
// queue is finished, not yet started, or absent.
export function effectiveRoutineId(S, iso) {
  const ov = S.dayPlan?.[iso];
  if (ov === 'rest') return null;
  const pin = pinState(S, ov);
  if (pin === 'open') return ov;
  if (!pin && ov && S.routines?.some(r => r?.id === ov)) return ov;
  const q = queueNext(S, iso);
  if (q) return q;
  const wd = new Date(iso + 'T12:00:00').getDay();
  // The planner's weekday pointers stay hidden on a live queue day even when it has no session for
  // it (every remaining one pinned to another day): those sessions have their days.
  const live = queueLiveOn(S, iso);
  const list = [].concat(S.week?.[wd] || []);
  if (!list.length) return null;
  const known = new Set((S.routines || []).map(r => r?.id));
  const queued = live ? new Set(S.queue.ids) : null;
  return list.find(id => known.has(id) && !(live && queued.has(id))) || null;
}

// Is `iso` a day the queue speaks for, with sessions still to do? (`today === iso` here, so
// "the queue's day" is any day from startsOn on.)
export function queueLiveOn(S, iso) {
  const q = queueOf(S);
  if (!q || iso < q.startsOn) return false;
  const done = doneIds(S, q);
  return q.ids.some(id => !done.has(id));
}

// --- The week's tally and the day's plan, for the Home Screen widget (api/widget.js) ---
// Hand-copied like everything above: weekTally from frontend lib/queue.js, effectiveRoutineIds
// from lib/history.js. queue.test.js holds the same cases as lib/queue.test.js for both.

// The profile's first weekday (frontend lib/format.js weekStartOf) and the week an ISO date falls
// in, as the date its week starts on. Calendar arithmetic at UTC noon, as in streak.js.
export const weekStartOf = S => (S?.weekStart === 0 ? 0 : 1);
const DAY_MS = 86400000;
export function weekKey(iso, ws) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = Date.parse(iso + 'T12:00:00Z');
  if (Number.isNaN(t)) return null;
  const offset = (new Date(t).getUTCDay() - ws + 7) % 7;
  return new Date(t - offset * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The streak card's fraction, { done, planned }, for the week `today` is in (lib/queue.js has the
 * whole rule). Without a live queue: this calendar week's workouts over the weekdays that plan a
 * routine that still exists. With one: the queue's sessions plus your own weekdays, and its done
 * sessions plus every other workout this week. One pass over the workouts, as the rest of this file.
 */
export function weekTally(S, today) {
  const ws = weekStartOf(S);
  const week = weekKey(today, ws);
  const workouts = (Array.isArray(S.workouts) ? S.workouts : []).filter(w => w && typeof w === 'object');
  const thisWeek = workouts.filter(w => weekKey(w.d, ws) === week);
  const q0 = queueOf(S);
  const q = q0 && today >= q0.startsOn ? q0 : null;
  const known = new Set((S.routines || []).map(r => r?.id));
  // "Covered by the queue" is tested against the raw ids, as in the frontend: a weekday pointer to
  // a queue routine deleted mid-week is still not a day you planned yourself.
  const raw = new Set(q ? S.queue.ids : []);
  const unqueued = id => !raw.has(id);
  const ownDays = Object.values(S.week || {}).filter(ids => [].concat(ids || []).some(id => known.has(id) && unqueued(id))).length;
  if (!q) return { done: thisWeek.length, planned: ownDays };
  // The workout that earns each session its credit: the earliest one the DONE RULE accepts.
  const want = new Set(q.ids), names = new Map(), first = new Map();
  for (const r of S.routines || []) if (want.has(r?.id) && !names.has(r.id)) names.set(r.id, r.name);
  const before = (a, b) => ((a.d || '') < (b.d || '') ? true : (a.d || '') > (b.d || '') ? false : (a.start || 0) < (b.start || 0));
  for (const w of workouts) {
    const byClock = (w.start ?? 0) >= S.queue.since;
    const byName = S.queue.strict !== true && String(w.d || '') >= q.startsOn;
    if (!byClock && !byName) continue;
    let parts;
    for (const id of routineIdsOf(w)) {
      if (!want.has(id)) continue;
      if (!byClock && !(parts ??= nameParts(w)).includes(names.get(id))) continue;
      const cur = first.get(id);
      if (!cur || before(w, cur)) first.set(id, w);
    }
  }
  const credited = new Set(first.values());
  const other = thisWeek.filter(w => !credited.has(w) || routineIdsOf(w).some(unqueued)).length;
  return { done: first.size + other, planned: q.ids.length + ownDays };
}

/**
 * The routine ids planned for `iso`, in order (frontend lib/history.js effectiveRoutineIds): a
 * per-date override, else the queue's session for the day with the weekday's own routines riding
 * along, else the weekday's routines. `[]` on a rest day.
 */
export function effectiveRoutineIds(S, iso) {
  const known = new Set((S.routines || []).map(r => r?.id));
  const ov = S.dayPlan?.[iso];
  if (ov === 'rest') return [];
  const pin = pinState(S, ov);
  if (!pin && ov && known.has(ov)) return [ov];
  const wd = new Date(iso + 'T12:00:00Z').getUTCDay();
  const weekday = [].concat(S.week?.[wd] || []).filter(id => known.has(id));
  const q = pin === 'open' ? ov : queueNext(S, iso);
  const queued = new Set(Array.isArray(S.queue?.ids) ? S.queue.ids : []);
  const own = q || queueLiveOn(S, iso) ? weekday.filter(id => !queued.has(id)) : weekday;
  return q ? [q, ...own] : own;
}
