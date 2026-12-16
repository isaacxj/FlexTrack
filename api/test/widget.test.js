// The Home Screen widget's numbers (widget.js). The heatmap cases are the same as
// frontend/src/lib/heatmap-data.test.js, which tests the original of the hand copy; change one,
// change the other. The last tests run both copies over the same profile, and pin the accent
// list against the app's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMetric, heatmapMetricOf, dayTotals, shadeThresholds, shadeLevel, heatmapWeeks, savedVolume,
  streakWeeks, deriveSessionName, todayPlanName, accentOf, ACCENTS, widgetHeatmap, widgetToday, WIDGET_WEEKS
} from '../widget.js';
import * as app from '../../frontend/src/lib/heatmap-data.js';
import { ACCENTS as APP_ACCENTS } from '../../frontend/src/lib/format.js';

const MIN = 60000;
const at = (d, minutes, vol = 0) => ({ d, start: Date.parse(d + 'T18:00:00'), end: Date.parse(d + 'T18:00:00') + minutes * MIN, vol });

// --- the same cases as lib/heatmap-data.test.js ---
test('reads the metric the profile picked, time unless it says volume', () => {
  assert.equal(heatmapMetricOf({ heatmapMetric: 'vol' }), 'vol');
  assert.equal(heatmapMetricOf({ heatmapMetric: 'time' }), 'time');
  assert.equal(heatmapMetricOf({}), 'time');
  assert.equal(heatmapMetricOf(null), 'time');
  assert.equal(normalizeMetric('min'), 'time');
});

test('totals workouts, volume and whole minutes per day, and skips what has no day', () => {
  const totals = dayTotals([
    at('2026-12-14', 40, 1000),
    at('2026-12-14', 20.4, 500),
    at('2026-12-15', 30, -50),
    { d: 'not a date', start: 'nope', vol: 900 },
    null,
  ], savedVolume);
  assert.deepEqual(totals, {
    '2026-12-14': { n: 2, vol: 1500, min: 60 },
    '2026-12-15': { n: 1, vol: 0, min: 30 },
  });
  assert.deepEqual(dayTotals(undefined, savedVolume), {});
});

test('splits the days with a workout at the quartiles of the metric', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'];
  const workouts = days.map((d, i) => at(d, (i + 1) * 10, (8 - i) * 1000));
  workouts.push(at('2026-12-09', 0, 0));
  const totals = dayTotals(workouts, savedVolume);

  const time = shadeThresholds(totals, 'time');
  assert.deepEqual(time, [30, 50, 70]);
  assert.deepEqual(days.map(d => shadeLevel(totals[d], 'time', time)), [1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(shadeLevel(totals['2026-12-09'], 'time', time), 1);
  assert.equal(shadeLevel(totals['2026-12-10'], 'time', time), 0);

  const vol = shadeThresholds(totals, 'vol');
  assert.deepEqual(vol, [3000, 5000, 7000]);
  assert.deepEqual(days.map(d => shadeLevel(totals[d], 'vol', vol)), [4, 4, 3, 3, 2, 2, 1, 1]);
});

test('has no thresholds to speak of without a day of the metric', () => {
  const totals = dayTotals([at('2026-12-01', 0, 0)], savedVolume);
  assert.deepEqual(shadeThresholds(totals, 'time'), [0, 0, 0]);
  assert.equal(shadeLevel(totals['2026-12-01'], 'time', [0, 0, 0]), 1);
});

test('lays out whole weeks ending with the current one, on the profile’s first weekday', () => {
  const monday = heatmapWeeks('2026-12-16', 1, 2);
  assert.deepEqual(monday.map(c => c.start), ['2026-11-30', '2026-12-07', '2026-12-14']);
  assert.deepEqual(monday[2].days, ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  assert.deepEqual(heatmapWeeks('2026-12-16', 0, 0), [{ start: '2026-12-13', days: ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'] }]);
  assert.deepEqual(heatmapWeeks('2027-01-01', 1, 0)[0].days, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(heatmapWeeks('2026-12-16', 1, 25).length, 26);
});

// --- both copies side by side ---
function profile() {
  const workouts = [];
  // A year of irregular training: a deterministic spread of durations and volumes.
  for (let i = 0; i < 365; i += 1 + (i * 7) % 4) {
    const d = new Date(Date.UTC(2025, 11, 17) + i * 86400000).toISOString().slice(0, 10);
    workouts.push(at(d, (i * 37) % 95, ((i * 53) % 17) * 400));
  }
  workouts.push({ d: '2026-12-10', vol: '1500' }, { d: '2026-12-11', start: 'x', end: 'y', vol: null });
  return workouts;
}

test('the api copy shades every day the way the app does', () => {
  const workouts = profile();
  for (const metric of ['time', 'vol']) {
    const ours = dayTotals(workouts, savedVolume);
    const theirs = app.dayTotals(workouts, savedVolume);
    assert.deepEqual(ours, theirs);
    const t = shadeThresholds(ours, metric);
    assert.deepEqual(t, app.shadeThresholds(theirs, metric));
    for (const day of Object.keys(theirs)) assert.equal(shadeLevel(ours[day], metric, t), app.shadeLevel(theirs[day], metric, t), day);
  }
  for (const today of ['2026-12-16', '2026-12-20', '2026-12-21', '2027-03-01'])
    for (const ws of [0, 1]) assert.deepEqual(heatmapWeeks(today, ws, 25), app.heatmapWeeks(today, ws, 25), `${today} ${ws}`);
});

test('the accent list is the app’s, and a custom colour is used only when it is one', () => {
  assert.deepEqual(ACCENTS, APP_ACCENTS);
  assert.equal(accentOf({}), '#30d158');
  assert.equal(accentOf({ accent: 'orange' }), '#ff9f0a');
  assert.equal(accentOf({ accent: 'custom', accentCustom: '#FF8800' }), '#ff8800');
  assert.equal(accentOf({ accent: 'custom', accentCustom: 'red;x' }), '#30d158');
  assert.equal(accentOf({ accent: 'not-yet-known' }), '#30d158');
});

// --- the rest of the widget ---
test('the week streak counts this week once it has a workout, else from last week', () => {
  const S = { weekStart: 1, workouts: [{ d: '2026-12-01' }, { d: '2026-12-08' }, { d: '2026-12-15' }, { d: '2026-11-17' }] };
  assert.equal(streakWeeks(S, '2026-12-16'), 3);
  // A Sunday-start week: 2026-12-13 starts the week of the 15th, so the count is the same.
  assert.equal(streakWeeks({ ...S, weekStart: 0 }, '2026-12-16'), 3);
  // The week has not started yet: last week's still counts, and this one does not break it.
  assert.equal(streakWeeks({ workouts: S.workouts.slice(0, 2) }, '2026-12-16'), 2);
  assert.equal(streakWeeks({ workouts: [] }, '2026-12-16'), 0);
  assert.equal(streakWeeks({ workouts: [{ d: '2026-11-01' }] }, '2026-12-16'), 0);
});

test('today’s plan: the day’s routines with exercises, merged as the app names them', () => {
  assert.equal(deriveSessionName([]), null);
  assert.equal(deriveSessionName(['A', 'B', 'C']), 'A + B + C');
  assert.equal(deriveSessionName(['A', 'B', 'C', 'D']), 'A + B + 2 more');
  const routines = [{ id: 'p', name: 'Push', ex: [{ id: 'bench' }] }, { id: 'c', name: 'Core', ex: [{ id: 'plank' }] }, { id: 'e', name: 'Empty', ex: [] }];
  // 2026-12-16 is a Wednesday (getDay 3).
  assert.equal(todayPlanName({ routines, week: { 3: ['p', 'c'] }, dayPlan: {}, workouts: [] }, '2026-12-16'), 'Push + Core');
  assert.equal(todayPlanName({ routines, week: { 3: ['e'] }, dayPlan: {}, workouts: [] }, '2026-12-16'), null);
  assert.equal(todayPlanName({ routines, week: { 3: ['p'] }, dayPlan: { '2026-12-16': 'rest' }, workouts: [] }, '2026-12-16'), null);
  assert.equal(todayPlanName({ routines, week: {}, dayPlan: { '2026-12-16': 'c' }, workouts: [] }, '2026-12-16'), 'Core');
});

test('the phone’s date is taken when it is a real one within a day of the server’s', () => {
  const now = Date.parse('2026-12-16T23:30:00Z');
  assert.equal(widgetToday({}, '2026-12-17', now), '2026-12-17');
  assert.equal(widgetToday({}, '2026-12-15', now), '2026-12-15');
  assert.equal(widgetToday({}, '2026-12-19', now), '2026-12-16');
  assert.equal(widgetToday({}, '2026-02-30', now), '2026-12-16');
  assert.equal(widgetToday({ reminder: { tz: 'Pacific/Auckland' } }, null, now), '2026-12-17');
  assert.equal(widgetToday({ reminder: { tz: 'Not/AZone' } }, undefined, now), '2026-12-16');
});

test('the payload: half a year of shades and the few numbers around it, nothing else', () => {
  const S = {
    weekStart: 1, heatmapMetric: 'time', accent: 'orange', unit: 'kg',
    routines: [{ id: 'p', name: 'Push Day', ex: [{ id: 'bench', sets: 3, w: 100 }] }],
    week: { 1: ['p'], 3: ['p'], 5: ['p'] }, dayPlan: {},
    workouts: [
      { ...at('2026-12-14', 50, 4200), routineIds: ['p'], name: 'Secret session', entries: [{ id: 'bench', sets: [{ w: 100, r: 5, done: true }] }] },
      { ...at('2026-12-08', 20, 900), routineIds: ['p'], name: 'Older' },
    ],
    bodyweight: [{ d: '2026-12-14', w: 80 }], reminder: { tz: 'Europe/Zurich' },
  };
  const out = widgetHeatmap(S, '2026-12-16');
  assert.deepEqual(Object.keys(out).sort(), ['accent', 'from', 'levels', 'metric', 'plan', 'streak', 'today', 'v', 'week', 'weekStart']);
  assert.equal(out.levels.length, WIDGET_WEEKS * 7);
  assert.equal(out.from, '2026-06-22');
  const idx = d => (Date.parse(d + 'T12:00:00Z') - Date.parse(out.from + 'T12:00:00Z')) / 86400000;
  assert.equal(out.levels[idx('2026-12-14')], 4);
  // Two days with minutes, 20 and 50: 20 is the 25th percentile itself, so the second shade.
  assert.equal(out.levels[idx('2026-12-08')], 2);
  assert.equal(out.levels[idx('2026-12-15')], 0);
  assert.ok(out.levels.slice(idx('2026-12-17')).every(l => l === 0), 'days after today are blank');
  assert.equal(out.streak, 2);
  assert.deepEqual(out.week, { done: 1, planned: 3 });
  assert.equal(out.plan, 'Push Day');
  assert.equal(out.accent, '#ff9f0a');
  const text = JSON.stringify(out);
  for (const secret of ['Secret', 'Older', 'bench', 'Zurich', '80']) assert.ok(!text.includes(secret), secret);
  // Not a profile at all: an empty heatmap, not an error.
  assert.equal(widgetHeatmap(null, '2026-12-16').levels.every(l => l === 0), true);
});
