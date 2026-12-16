// Streak guard. The server sends the push (api/streak.js, a hand copy of this file: the api image
// cannot import the frontend, so change both together); Home uses this half to say the same thing
// on the streak card. streak-guard.test.js and api/test/streak.test.js hold the same cases.
//
// The streak is the number of weeks in a row with at least one workout (history.js streakWeeks).
// A week without a workout yet does not break it until the week is over, so the last two days of
// a week that is still empty are when it is at risk.

const noon = iso => Date.parse(iso + 'T12:00:00Z')
const isoOf = ms => new Date(ms).toISOString().slice(0, 10)
const weekdayOf = iso => new Date(noon(iso)).getUTCDay()
const weekStartOf = S => (S?.weekStart === 0 ? 0 : 1)
const offsetInWeek = (iso, ws) => (weekdayOf(iso) - ws + 7) % 7
const weekKey = (iso, ws) => isoOf(noon(iso) - offsetInWeek(iso, ws) * 86400000)

export const STREAK_GUARD_DAYS = 2
const MAX_WEEKS = 520

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

function weeksBefore(S, iso, ws) {
  const weeks = new Set()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (w && isDate(w.d) && w.d <= iso) weeks.add(weekKey(w.d, ws))
  }
  let streak = 0
  let wk = noon(weekKey(iso, ws)) - 7 * 86400000
  while (streak < MAX_WEEKS && weeks.has(isoOf(wk))) { streak++; wk -= 7 * 86400000 }
  return streak
}

/**
 * { weeks, lastDay } when the streak is at risk on `iso`, else null: one of the week's last two
 * days, no workout yet this week, and a streak of at least one week behind it to lose.
 */
export function streakGuardFor(S, iso) {
  if (!isDate(iso)) return null
  const ws = weekStartOf(S)
  const daysLeft = 6 - offsetInWeek(iso, ws)
  if (daysLeft >= STREAK_GUARD_DAYS) return null
  const thisWeek = weekKey(iso, ws)
  const workouts = Array.isArray(S?.workouts) ? S.workouts : []
  if (workouts.some(w => w && isDate(w.d) && w.d <= iso && weekKey(w.d, ws) === thisWeek)) return null
  const weeks = weeksBefore(S, iso, ws)
  return weeks ? { weeks, lastDay: daysLeft === 0 } : null
}

/** Streak protection is on unless it was switched off. */
export const streakGuardOn = r => !!r && r.streak !== false
