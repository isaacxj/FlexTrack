import { describe, expect, it } from 'vitest'
import { SHADES, normalizeMetric, heatmapMetricOf, dayTotals, shadeThresholds, shadeLevel, heatmapWeeks } from './heatmap-data.js'

// The same cases live in api/test/widget.test.js, which tests the api's hand copy of these rules
// (api/widget.js). Change one, change the other. Volume here is the session's saved `vol`, which
// is what the api reads; the app itself passes sessionVolume.
const MIN = 60000
const at = (d, minutes, vol = 0) => ({ d, start: Date.parse(d + 'T18:00:00'), end: Date.parse(d + 'T18:00:00') + minutes * MIN, vol })
const savedVol = w => w.vol

describe('heatmap data', () => {
  it('reads the metric the profile picked, time unless it says volume', () => {
    expect(heatmapMetricOf({ heatmapMetric: 'vol' })).toBe('vol')
    expect(heatmapMetricOf({ heatmapMetric: 'time' })).toBe('time')
    expect(heatmapMetricOf({})).toBe('time')
    expect(heatmapMetricOf(null)).toBe('time')
    expect(normalizeMetric('min')).toBe('time')
    expect(SHADES).toBe(5)
  })

  it('totals workouts, volume and whole minutes per day, and skips what has no day', () => {
    const totals = dayTotals([
      at('2026-12-14', 40, 1000),
      at('2026-12-14', 20.4, 500),
      at('2026-12-15', 30, -50),
      { d: 'not a date', start: 'nope', vol: 900 },
      null,
    ], savedVol)
    expect(totals).toEqual({
      '2026-12-14': { n: 2, vol: 1500, min: 60 },
      '2026-12-15': { n: 1, vol: 0, min: 30 },
    })
    expect(dayTotals(undefined, savedVol)).toEqual({})
  })

  it('splits the days with a workout at the quartiles of the metric', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']
    const workouts = days.map((d, i) => at(d, (i + 1) * 10, (8 - i) * 1000))
    workouts.push(at('2026-12-09', 0, 0))
    const totals = dayTotals(workouts, savedVol)

    const time = shadeThresholds(totals, 'time')
    expect(time).toEqual([30, 50, 70])
    expect(days.map(d => shadeLevel(totals[d], 'time', time))).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
    // A workout with none of the metric is still a day trained; no workout is no shade.
    expect(shadeLevel(totals['2026-12-09'], 'time', time)).toBe(1)
    expect(shadeLevel(totals['2026-12-10'], 'time', time)).toBe(0)

    // Volume ranks the same days the other way round.
    const vol = shadeThresholds(totals, 'vol')
    expect(vol).toEqual([3000, 5000, 7000])
    expect(days.map(d => shadeLevel(totals[d], 'vol', vol))).toEqual([4, 4, 3, 3, 2, 2, 1, 1])
  })

  it('has no thresholds to speak of without a day of the metric', () => {
    const totals = dayTotals([at('2026-12-01', 0, 0)], savedVol)
    expect(shadeThresholds(totals, 'time')).toEqual([0, 0, 0])
    expect(shadeLevel(totals['2026-12-01'], 'time', [0, 0, 0])).toBe(1)
  })

  it('lays out whole weeks ending with the current one, on the profile’s first weekday', () => {
    // 2026-12-16 is a Wednesday.
    const monday = heatmapWeeks('2026-12-16', 1, 2)
    expect(monday.map(c => c.start)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14'])
    expect(monday[2].days).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
    const sunday = heatmapWeeks('2026-12-16', 0, 0)
    expect(sunday).toEqual([{ start: '2026-12-13', days: ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'] }])
    // A week across a month and a year end.
    expect(heatmapWeeks('2027-01-01', 1, 0)[0].days).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(heatmapWeeks('2026-12-16', 1, 25)).toHaveLength(26)
  })
})
