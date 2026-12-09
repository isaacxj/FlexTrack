// Streak guard — the server half. Hand-copied (not imported) from frontend/src/lib/streak-guard.js,
// as nudge.js is from lib/nudge.js: the api image cannot import the frontend. Change both together;
// streak.test.js and lib/streak-guard.test.js hold the same cases.
//
// The streak is the number of weeks in a row with at least one workout (lib/history.js
// streakWeeks). A week without a workout yet does not break it until the week is over, so the
// last two days of a week that is still empty are when it is at risk. That is when the guard
// speaks: with the streak's length, and whether today is the last chance.

// Calendar arithmetic on ISO dates at UTC noon: no zone or DST edge can move the day.
const noon = iso => Date.parse(iso + 'T12:00:00Z');
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = iso => new Date(noon(iso)).getUTCDay();
// The profile's first weekday: Sunday (0) when asked for, Monday otherwise (lib/format.js weekStartOf).
const weekStartOf = S => (S?.weekStart === 0 ? 0 : 1);
const offsetInWeek = (iso, ws) => (weekdayOf(iso) - ws + 7) % 7;
const weekKey = (iso, ws) => isoOf(noon(iso) - offsetInWeek(iso, ws) * 86400000);

// The days of the week, counted from its last day, on which the guard speaks: 0 is the last day.
export const STREAK_GUARD_DAYS = 2;
// Never count further back than this; ten years of weeks is far past any real streak.
const MAX_WEEKS = 520;

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Weeks in a row with a workout, counting back from the week before `iso`'s. */
function weeksBefore(S, iso, ws) {
  const weeks = new Set();
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (w && isDate(w.d) && w.d <= iso) weeks.add(weekKey(w.d, ws));
  }
  let streak = 0;
  let wk = noon(weekKey(iso, ws)) - 7 * 86400000;
  while (streak < MAX_WEEKS && weeks.has(isoOf(wk))) { streak++; wk -= 7 * 86400000; }
  return streak;
}

/**
 * { weeks, lastDay } when the streak is at risk on `iso`, else null: one of the week's last two
 * days, no workout yet this week, and a streak of at least one week behind it to lose.
 */
export function streakGuardFor(S, iso) {
  if (!isDate(iso)) return null;
  const ws = weekStartOf(S);
  const daysLeft = 6 - offsetInWeek(iso, ws);
  if (daysLeft >= STREAK_GUARD_DAYS) return null;
  const thisWeek = weekKey(iso, ws);
  const workouts = Array.isArray(S?.workouts) ? S.workouts : [];
  if (workouts.some(w => w && isDate(w.d) && w.d <= iso && weekKey(w.d, ws) === thisWeek)) return null;
  const weeks = weeksBefore(S, iso, ws);
  return weeks ? { weeks, lastDay: daysLeft === 0 } : null;
}

// The push goes out from 18:00 until 21:30 on the user's clock, once per date.
const FROM = 18 * 60, UNTIL = 21 * 60 + 30;
export function streakWindowOpen(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return false;
  const now = Number(m[1]) * 60 + Number(m[2]);
  return now >= FROM && now <= UNTIL;
}

/** Streak protection is on unless it was switched off: it only ever speaks when there is a streak to lose. */
export const streakGuardOn = r => !!r && r.streak !== false;
