// The daily activity heatmap's numbers: one total per day and the shade (0 to 4) each day gets.
// The Stats screen draws them (components/Heatmap.jsx) and the Home Screen widget endpoint serves
// them (api/widget.js). The api image cannot import the frontend, so api/widget.js holds a hand
// copy of the rules below. Change both together; heatmap-data.test.js and api/test/widget.test.js
// hold the same cases.
//
// The shade is relative to your own training: the days with a workout are split at the 25th,
// 50th and 75th percentile of the chosen metric (minutes or volume), over every day ever logged,
// not just the days on screen. A day with a workout but none of the metric (a session without a
// clock, or bodyweight work under the volume metric) is the lightest shade.
import { isoOf, weekDayOffset } from './format.js'
import { workoutDay, workoutDuration } from './history.js'

export const SHADES = 5

/** 'vol' or 'time': anything else reads as time, the default. */
export const normalizeMetric = value => (value === 'vol' ? 'vol' : 'time')
/** The metric the profile has picked on the Stats screen. */
export const heatmapMetricOf = S => normalizeMetric(S?.heatmapMetric)

/**
 * `{ [iso]: { n, vol, min } }`: workouts, volume and whole minutes per calendar day.
 * `volumeOf(w)` is one session's volume; the app passes sessionVolume so units and the warm-up
 * switch apply.
 */
export function dayTotals(workouts, volumeOf) {
  const agg = {}
  for (const w of Array.isArray(workouts) ? workouts : []) {
    const day = workoutDay(w)
    if (!day) continue
    const a = agg[day] = agg[day] || { n: 0, vol: 0, min: 0 }
    a.n++
    a.vol += Math.max(0, Number(volumeOf(w)) || 0)
    a.min += Math.max(0, Math.round(workoutDuration(w) / 60000))
  }
  return agg
}

const valueOf = (a, metric) => (normalizeMetric(metric) === 'vol' ? a.vol : a.min)

/** `[t1, t2, t3]`: the 25th, 50th and 75th percentile of the metric over the days that have any. */
export function shadeThresholds(totals, metric) {
  const values = Object.values(totals || {}).map(a => valueOf(a, metric)).filter(v => v > 0).sort((a, b) => a - b)
  const q = p => (values.length ? values[Math.min(values.length - 1, Math.floor(p * values.length))] : 0)
  return [q(0.25), q(0.5), q(0.75)]
}

/** 0 for no workout, 1 to 4 for a day with one: higher is more of the metric. */
export function shadeLevel(a, metric, [t1, t2, t3]) {
  if (!a) return 0
  const v = valueOf(a, metric)
  if (!v) return 1
  return v >= t3 ? 4 : v >= t2 ? 3 : v >= t1 ? 2 : 1
}

/**
 * The heatmap's columns, oldest first: the week `todayIso` falls in and the `weeks` before it,
 * each starting on the profile's first weekday (`ws`, a getDay() index) and listing its seven
 * ISO dates in display order. Days after today are in the last column too.
 */
export function heatmapWeeks(todayIso, ws, weeks) {
  const today = new Date(todayIso + 'T12:00:00')
  const end = new Date(today)
  end.setDate(today.getDate() - weekDayOffset(today.getDay(), ws))
  const cols = []
  for (let wk = weeks; wk >= 0; wk--) {
    const start = new Date(end)
    start.setDate(end.getDate() - wk * 7)
    const days = []
    for (let d = 0; d < 7; d++) {
      const day = new Date(start)
      day.setDate(start.getDate() + d)
      days.push(isoOf(day))
    }
    cols.push({ start: days[0], days })
  }
  return cols
}
