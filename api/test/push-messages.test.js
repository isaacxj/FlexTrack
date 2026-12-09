import test from 'node:test';
import assert from 'node:assert/strict';
import { dayReminderPush, followUpPush, restTimerPush, routineEmoji, streakPush, testPush } from '../push-messages.js';

test('localizes every server-generated notification in pt-BR', () => {
  assert.deepEqual(restTimerPush('pt-BR'), {
    title: 'Descanso terminado 💪',
    body: 'Hora da próxima série.',
    tag: 'rest-timer',
  });
  assert.deepEqual(testPush('pt-BR'), {
    title: 'openGym',
    body: 'Notificação de teste ✅ É assim que os alertas aparecem.',
    tag: 'test',
  });
  assert.deepEqual(dayReminderPush('pt-BR', { name: 'Treino A', emoji: '💪' }), {
    title: '💪 Treino A hoje',
    body: 'Está no seu plano. Bora treinar 💪',
    tag: 'day-reminder',
  });
});

test('keeps the existing English copy as the fallback', () => {
  assert.deepEqual(restTimerPush('fr'), restTimerPush('en'));
  assert.equal(dayReminderPush('unknown', null).title, 'Workout planned today');
  assert.equal(testPush(undefined).body, 'Test notification ✅ This is what alerts look like.');
});

// Routines stopped storing a literal emoji when the glyph picker landed: `emoji` now holds an
// icon key the app renders as an SVG. A notification has no SVG, so before this the reminder
// read "dumbbell Push today" — the key's own name, on the lock screen.
test('renders a routine glyph key as an emoji, never as its name', () => {
  assert.equal(routineEmoji('dumbbell'), '🏋️');
  assert.equal(routineEmoji('figureRun'), '🏃');
  assert.equal(routineEmoji('legs'), '🦵');
  assert.equal(
    dayReminderPush('pt-BR', { name: 'Costas e Bíceps', emoji: 'dumbbell' }).title,
    '🏋️ Costas e Bíceps hoje',
  );
});

test('leaves a literal emoji alone and falls back for anything else', () => {
  assert.equal(routineEmoji('💪'), '💪');
  assert.equal(routineEmoji('🏋️‍♀️'), '🏋️‍♀️');
  // An icon key the picker no longer offers is still ASCII, so it falls back to the default
  // rather than reaching the phone as a word.
  assert.equal(routineEmoji('trophy'), '🏋️');
  assert.equal(routineEmoji(''), '🏋️');
  assert.equal(routineEmoji(undefined), '🏋️');
});

test('the day reminder says what the day holds', () => {
  const push = { name: 'Push Day', emoji: 'barbell' };
  assert.equal(dayReminderPush('en', push, ['dumbbell bench press', 'push-up']).body, "Dumbbell bench press, push-up. Let's go 💪");
  assert.equal(
    dayReminderPush('en', push, ['goblet squat', 'lunge', 'glute bridge', 'calf raise', 'dead bug']).body,
    "Goblet squat, lunge, glute bridge +2 more. Let's go 💪",
  );
  assert.equal(dayReminderPush('pt-BR', push, ['a', 'b', 'c', 'd']).body, 'A, b, c +1. Bora treinar 💪');
  // nothing to list keeps the plain line
  assert.equal(dayReminderPush('en', push, []).body, "It's on your plan. Let's go 💪");
  assert.equal(dayReminderPush('en', push, [null, '  ']).body, "It's on your plan. Let's go 💪");
});

test('a name with $ in it is printed as written', () => {
  assert.equal(dayReminderPush('en', null, ["$& curl"]).body, "$& curl. Let's go 💪");
  assert.equal(followUpPush('en', { name: '$1 Upper' }).title, '⏰ Still time for $1 Upper');
});

test('follow-up and streak pushes', () => {
  assert.deepEqual(followUpPush('en', { name: 'Leg Day' }), {
    title: '⏰ Still time for Leg Day',
    body: "It's not logged yet. Even a short session keeps you on track.",
    tag: 'day-reminder',
  });
  assert.equal(followUpPush('en', null).title, '⏰ Still time to train today');
  assert.deepEqual(streakPush('en', { weeks: 6, lastDay: false }), {
    title: '🔥 Your 6-week streak is on the line',
    body: 'No workout yet this week. Get one in by tomorrow to keep it going.',
    tag: 'streak',
  });
  assert.equal(streakPush('en', { weeks: 1, lastDay: true }).title, '🔥 Your streak is on the line');
  assert.equal(streakPush('en', { weeks: 1, lastDay: true }).body, 'Last day of the week. One workout today keeps it alive.');
  assert.equal(streakPush('pt-BR', { weeks: 3, lastDay: true }).title, '🔥 Sua sequência de 3 semanas está em jogo');
  assert.deepEqual(streakPush('fr', { weeks: 2, lastDay: false }), streakPush('en', { weeks: 2, lastDay: false }));
});
