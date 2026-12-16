// Streak guard, the app half. api/test/streak.test.js holds the same cases.
import { expect, it } from 'vitest'
import { streakGuardFor, streakGuardOn } from './streak-guard.js'

// 2026-09-07 is a Monday. With a Monday start the week runs to Sunday 09-13.
const w = d => ({ id: 'w' + d, d })
const twoWeeks = [w('2026-08-26'), w('2026-09-02')]

it('quiet early in the week, speaks on its last two days', () => {
  const S = { workouts: twoWeeks }
  expect(streakGuardFor(S, '2026-09-07')).toBe(null)
  expect(streakGuardFor(S, '2026-09-11')).toBe(null)
  expect(streakGuardFor(S, '2026-09-12')).toEqual({ weeks: 2, lastDay: false })
  expect(streakGuardFor(S, '2026-09-13')).toEqual({ weeks: 2, lastDay: true })
})

it('quiet once this week has a workout', () => {
  expect(streakGuardFor({ workouts: [...twoWeeks, w('2026-09-08')] }, '2026-09-13')).toBe(null)
})

it('quiet with no streak to lose', () => {
  expect(streakGuardFor({ workouts: [] }, '2026-09-13')).toBe(null)
  expect(streakGuardFor({ workouts: [w('2026-08-26')] }, '2026-09-13')).toBe(null)
  expect(streakGuardFor({}, '2026-09-13')).toBe(null)
})

it('a later workout does not count for an earlier day', () => {
  expect(streakGuardFor({ workouts: [...twoWeeks, w('2026-09-14')] }, '2026-09-13')).toEqual({ weeks: 2, lastDay: true })
})

it('follows a Sunday week start', () => {
  // Sunday start: the week of 09-07 runs Sun 09-06 to Sat 09-12.
  const S = { weekStart: 0, workouts: [w('2026-09-01')] }
  expect(streakGuardFor(S, '2026-09-10')).toBe(null)
  expect(streakGuardFor(S, '2026-09-11')).toEqual({ weeks: 1, lastDay: false })
  expect(streakGuardFor(S, '2026-09-12')).toEqual({ weeks: 1, lastDay: true })
  expect(streakGuardFor(S, '2026-09-13')).toBe(null)
})

it('ignores records it cannot read', () => {
  expect(streakGuardFor({ workouts: [null, 7, { d: 'x' }, ...twoWeeks] }, '2026-09-13')).toEqual({ weeks: 2, lastDay: true })
  expect(streakGuardFor({ workouts: twoWeeks }, 'not a date')).toBe(null)
})

it('on by default, off only when switched off', () => {
  expect(streakGuardOn({ on: true })).toBe(true)
  expect(streakGuardOn({ on: true, streak: false })).toBe(false)
  expect(streakGuardOn(null)).toBe(false)
})
