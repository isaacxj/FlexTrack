// The Home Screen widget's data (GET /api/widget/heatmap): the Stats screen's daily heatmap for the
// last half year, the week streak, this week's tally, today's plan and the accent. Nothing else of
// the profile: no exercises, no weights, no names of past sessions.
//
// The heatmap rules are hand-copied (not imported) from frontend/src/lib/heatmap-data.js, as
// nudge.js is from lib/nudge.js: the api image cannot import the frontend. Change both together;
// test/widget.test.js and lib/heatmap-data.test.js hold the same cases, and widget.test.js also
// runs both copies side by side. The week streak is lib/history.js streakWeeks, the plan name
// lib/session-merge.js deriveSessionName, and the accent lib/accent.js accentPair(accentValue(S)).
//
// Volume is each session's saved `vol`. Every write path keeps it equal to the app's own recount
// of its work sets (lib/history.js workoutVolume), so the shades match the app's unless "Count
// warm-ups in volume" is on: then the app adds the warm-ups and the widget does not.
import { weekStartOf, weekKey, weekTally, effectiveRoutineIds } from './queue.js';

export const WIDGET_VERSION = 1;
// The current week and the 25 before it: about six months, the large widget's width.
export const WIDGET_WEEKS = 26;

const DAY_MS = 86400000;
const noon = iso => Date.parse(iso + 'T12:00:00Z');
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const isIso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isoOf(noon(v)) === v;

// --- lib/heatmap-data.js ---
export const normalizeMetric = value => (value === 'vol' ? 'vol' : 'time');
export const heatmapMetricOf = S => normalizeMetric(S?.heatmapMetric);

// lib/history.js workoutDay and workoutDuration: the saved calendar day, else the local day of the
// start (the server's zone is all there is here; only records without a date get that far).
const stamp = v => (typeof v === 'number' ? (Number.isFinite(v) ? v : null)
  : typeof v === 'string' && v.trim() ? (Number.isFinite(Number(v)) ? Number(v) : null) : null);
function workoutDay(w) {
  if (isIso(String(w?.d || ''))) return w.d;
  const start = stamp(w?.start);
  if (start === null) return null;
  const d = new Date(start);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function workoutDuration(w) {
  const start = stamp(w?.start), end = stamp(w?.end);
  return start !== null && end !== null ? Math.max(0, end - start) : 0;
}
export const savedVolume = w => w?.vol;

export function dayTotals(workouts, volumeOf) {
  const agg = {};
  for (const w of Array.isArray(workouts) ? workouts : []) {
    const day = workoutDay(w);
    if (!day) continue;
    const a = agg[day] = agg[day] || { n: 0, vol: 0, min: 0 };
    a.n++;
    a.vol += Math.max(0, Number(volumeOf(w)) || 0);
    a.min += Math.max(0, Math.round(workoutDuration(w) / 60000));
  }
  return agg;
}

const valueOf = (a, metric) => (normalizeMetric(metric) === 'vol' ? a.vol : a.min);

export function shadeThresholds(totals, metric) {
  const values = Object.values(totals || {}).map(a => valueOf(a, metric)).filter(v => v > 0).sort((a, b) => a - b);
  const q = p => (values.length ? values[Math.min(values.length - 1, Math.floor(p * values.length))] : 0);
  return [q(0.25), q(0.5), q(0.75)];
}

export function shadeLevel(a, metric, [t1, t2, t3]) {
  if (!a) return 0;
  const v = valueOf(a, metric);
  if (!v) return 1;
  return v >= t3 ? 4 : v >= t2 ? 3 : v >= t1 ? 2 : 1;
}

export function heatmapWeeks(todayIso, ws, weeks) {
  const end = noon(weekKey(todayIso, ws));
  const cols = [];
  for (let wk = weeks; wk >= 0; wk--) {
    const start = end - wk * 7 * DAY_MS;
    const days = [];
    for (let d = 0; d < 7; d++) days.push(isoOf(start + d * DAY_MS));
    cols.push({ start: days[0], days });
  }
  return cols;
}

// --- lib/history.js streakWeeks, at a given date instead of the clock ---
export function streakWeeks(S, today) {
  const workouts = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => w && typeof w === 'object');
  if (!workouts.length) return 0;
  const ws = weekStartOf(S);
  const weeks = new Set(workouts.map(w => weekKey(w.d, ws)));
  let streak = 0;
  let cur = noon(today);
  for (let i = 0; i < 520; i++) {
    if (weeks.has(weekKey(isoOf(cur), ws))) streak++;
    else if (i > 0) break;
    cur -= 7 * DAY_MS;
  }
  return streak;
}

// --- lib/session-merge.js deriveSessionName ---
export function deriveSessionName(names) {
  if (!names.length) return null;
  if (names.length <= 3) return names.join(' + ');
  return `${names[0]} + ${names[1]} + ${names.length - 2} more`;
}

// Today's plan as the iPhone widget names it (lib/widgets.js dayOf): the day's routines that have
// exercises, merged into one name. null on a rest day.
export function todayPlanName(S, today) {
  let ids = [];
  try { ids = effectiveRoutineIds(S, today); } catch { ids = []; }
  const routines = ids.map(id => (S.routines || []).find(r => r?.id === id)).filter(r => r && Array.isArray(r.ex) && r.ex.length);
  return routines.length ? deriveSessionName(routines.map(r => String(r.name || ''))) || null : null;
}

// --- lib/accent.js accentPair(accentValue(S)).accent, with lib/format.js ACCENTS ---
export const ACCENTS = { lime: '#30d158', sky: '#0a84ff', orange: '#ff9f0a', violet: '#bf5af2', pink: '#ff375f', red: '#ff453a', teal: '#40c8e0', gold: '#ffd60a' };
const HEX = /^#[0-9a-f]{6}$/i;
export function accentOf(S) {
  const k = S?.accent;
  if (typeof k === 'string' && Object.hasOwn(ACCENTS, k)) return ACCENTS[k];
  const hex = typeof S?.accentCustom === 'string' ? S.accentCustom.trim() : '';
  if (k === 'custom' && HEX.test(hex)) return hex.toLowerCase();
  return ACCENTS.lime;
}

/**
 * Everything the widget shows. `levels` holds one shade (0 to 4) per day from `from`, a whole
 * number of weeks starting on the profile's first weekday and ending with the current week, so
 * day i sits in column floor(i / 7), row i % 7. Days after `today` are 0.
 */
export function widgetHeatmap(S, today, { weeks = WIDGET_WEEKS } = {}) {
  const st = S && typeof S === 'object' ? S : {};
  const ws = weekStartOf(st);
  const metric = heatmapMetricOf(st);
  const totals = dayTotals(st.workouts, savedVolume);
  const thresholds = shadeThresholds(totals, metric);
  const cols = heatmapWeeks(today, ws, weeks - 1);
  const levels = cols.flatMap(c => c.days.map(d => (d > today ? 0 : shadeLevel(totals[d], metric, thresholds))));
  let week = { done: 0, planned: 0 };
  try { week = weekTally({ ...st, routines: st.routines || [], workouts: st.workouts || [] }, today); } catch { /* no fraction then */ }
  return {
    v: WIDGET_VERSION,
    today,
    weekStart: ws,
    metric,
    from: cols[0].start,
    levels,
    streak: streakWeeks(st, today),
    week: { done: week.done || 0, planned: week.planned || 0 },
    plan: todayPlanName(st, today),
    accent: accentOf(st),
  };
}



// The date the widget asks for (the phone's own, `?today=`), if it is a real date within a day of
// the server's: a phone's clock is at most 14 hours from UTC. Otherwise the date in the zone the
// reminders fire by (S.reminder.tz), else UTC.
export function widgetToday(S, asked, now) {
  const utc = isoOf(now);
  if (isIso(asked) && Math.abs(noon(asked) - noon(utc)) <= DAY_MS) return asked;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: S?.reminder?.tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
    const g = t => parts.find(x => x.type === t)?.value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch { return utc; }
}
