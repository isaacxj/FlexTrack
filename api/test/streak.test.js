// Streak guard, the server half. frontend/src/lib/streak-guard.test.js holds the same cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streakGuardFor, streakWindowOpen, streakGuardOn } from '../streak.js';

// 2026-09-07 is a Monday. With a Monday start the week runs to Sunday 09-13.
const w = d => ({ id: 'w' + d, d });
const twoWeeks = [w('2026-08-26'), w('2026-09-02')];

test('quiet early in the week, speaks on its last two days', () => {
  const S = { workouts: twoWeeks };
  assert.equal(streakGuardFor(S, '2026-09-07'), null);
  assert.equal(streakGuardFor(S, '2026-09-11'), null);
  assert.deepEqual(streakGuardFor(S, '2026-09-12'), { weeks: 2, lastDay: false });
  assert.deepEqual(streakGuardFor(S, '2026-09-13'), { weeks: 2, lastDay: true });
});

test('quiet once this week has a workout', () => {
  assert.equal(streakGuardFor({ workouts: [...twoWeeks, w('2026-09-08')] }, '2026-09-13'), null);
});

test('quiet with no streak to lose', () => {
  assert.equal(streakGuardFor({ workouts: [] }, '2026-09-13'), null);
  assert.equal(streakGuardFor({ workouts: [w('2026-08-26')] }, '2026-09-13'), null, 'a gap last week already ended it');
  assert.equal(streakGuardFor({}, '2026-09-13'), null);
});

test('a later workout does not count for an earlier day', () => {
  assert.deepEqual(streakGuardFor({ workouts: [...twoWeeks, w('2026-09-14')] }, '2026-09-13'), { weeks: 2, lastDay: true });
});

test('follows a Sunday week start', () => {
  // Sunday start: the week of 09-07 runs Sun 09-06 to Sat 09-12.
  const S = { weekStart: 0, workouts: [w('2026-09-01')] };
  assert.equal(streakGuardFor(S, '2026-09-10'), null);
  assert.deepEqual(streakGuardFor(S, '2026-09-11'), { weeks: 1, lastDay: false });
  assert.deepEqual(streakGuardFor(S, '2026-09-12'), { weeks: 1, lastDay: true });
  assert.equal(streakGuardFor(S, '2026-09-13'), null, 'a new week has started');
});

test('ignores records it cannot read', () => {
  assert.deepEqual(streakGuardFor({ workouts: [null, 7, { d: 'x' }, ...twoWeeks] }, '2026-09-13'), { weeks: 2, lastDay: true });
  assert.equal(streakGuardFor({ workouts: twoWeeks }, 'not a date'), null);
});

test('the push window is 18:00 to 21:30', () => {
  assert.equal(streakWindowOpen('17:59'), false);
  assert.equal(streakWindowOpen('18:00'), true);
  assert.equal(streakWindowOpen('21:30'), true);
  assert.equal(streakWindowOpen('21:31'), false);
  assert.equal(streakWindowOpen(undefined), false);
});

test('on by default, off only when switched off', () => {
  assert.equal(streakGuardOn({ on: true }), true);
  assert.equal(streakGuardOn({ on: true, streak: false }), false);
  assert.equal(streakGuardOn(null), false);
});
