import { NUDGE_COPY } from './nudge-copy.js';
import { lineIndex } from './nudge.js';

const COPY = {
  en: {
    restTitle: 'Rest over 💪',
    restBody: 'Time for your next set.',
    testBody: 'Test notification ✅ This is what alerts look like.',
    dayFallbackTitle: 'Workout planned today',
    dayRoutineSuffix: 'today',
    dayBody: "It's on your plan. Let's go 💪",
    dayListBody: "{0}. Let's go 💪",
    more: '+{0} more',
    followTitle: '⏰ Still time for {0}',
    followFallbackTitle: '⏰ Still time to train today',
    followBody: "It's not logged yet. Even a short session keeps you on track.",
    streakTitle: '🔥 Your {0}-week streak is on the line',
    streakTitleOne: '🔥 Your streak is on the line',
    streakBody: 'No workout yet this week. Get one in by tomorrow to keep it going.',
    streakLastBody: 'Last day of the week. One workout today keeps it alive.',
  },
  'pt-BR': {
    restTitle: 'Descanso terminado 💪',
    restBody: 'Hora da próxima série.',
    testBody: 'Notificação de teste ✅ É assim que os alertas aparecem.',
    dayFallbackTitle: 'Treino planejado para hoje',
    dayRoutineSuffix: 'hoje',
    dayBody: 'Está no seu plano. Bora treinar 💪',
    dayListBody: '{0}. Bora treinar 💪',
    more: '+{0}',
    followTitle: '⏰ Ainda dá tempo de {0}',
    followFallbackTitle: '⏰ Ainda dá tempo de treinar hoje',
    followBody: 'Ainda não foi registrado. Até um treino curto mantém você no ritmo.',
    streakTitle: '🔥 Sua sequência de {0} semanas está em jogo',
    streakTitleOne: '🔥 Sua sequência está em jogo',
    streakBody: 'Nenhum treino ainda nesta semana. Treine até amanhã para mantê-la.',
    streakLastBody: 'Último dia da semana. Um treino hoje mantém a sequência viva.',
  },
};

const copyFor = lang => COPY[lang] || COPY.en;

// A routine's `emoji` field held a literal emoji until the glyph redesign; since then it holds
// an icon key ('dumbbell', 'figureRun') that the app renders as an SVG. A push notification has
// no SVG to render, so an unmapped key reaches the phone as its own name — "dumbbell Push
// today". Keys are ASCII and emoji are not, so anything ASCII is looked up here (falling back
// rather than printing a word), and anything else is already an emoji and passes through.
// Mirrors frontend/src/lib/glyphs.js: GLYPHS is the full set the picker offers.
const DEFAULT_EMOJI = '🏋️';
const GLYPH_EMOJI = {
  figureStrength: '🏋️', arm: '💪', abs: '💥', legs: '🦵', pullup: '🧗',
  dumbbell: '🏋️', barbell: '🏋️', kettlebell: '🏋️', plate: '🏋️', machine: '🏋️',
  figureRun: '🏃', bike: '🚴', swim: '🏊', boxing: '🥊', timer: '⏱️',
  stretch: '🤸', moon: '🌙', heart: '❤️', flame: '🔥', bolt: '⚡',
};

export function routineEmoji(value) {
  if (!value) return DEFAULT_EMOJI;
  if (!/^[A-Za-z]+$/.test(value)) return value;
  return GLYPH_EMOJI[value] || DEFAULT_EMOJI;
}

export function restTimerPush(lang) {
  const copy = copyFor(lang);
  return { title: copy.restTitle, body: copy.restBody, tag: 'rest-timer' };
}

export function testPush(lang) {
  return { title: 'openGym', body: copyFor(lang).testBody, tag: 'test' };
}

// What the day holds, for the reminder's body: the first exercises by name and how many more.
// `names` comes from the tick (catalogue names, a custom exercise's own name); empty or missing
// keeps the plain line.
export const DAY_LIST_MAX = 3;
const sentence = n => n.charAt(0).toUpperCase() + n.slice(1);
function dayList(copy, names) {
  const list = (Array.isArray(names) ? names : []).filter(n => typeof n === 'string' && n.trim());
  if (!list.length) return null;
  const shown = list.slice(0, DAY_LIST_MAX).map((n, i) => (i ? n : sentence(n))).join(', ');
  const rest = list.length - DAY_LIST_MAX;
  return rest > 0 ? `${shown} ${copy.more.replace('{0}', rest)}` : shown;
}

export function dayReminderPush(lang, routine, names) {
  const copy = copyFor(lang);
  const list = dayList(copy, names);
  return {
    title: routine
      ? `${routineEmoji(routine.emoji)} ${routine.name} ${copy.dayRoutineSuffix}`
      : copy.dayFallbackTitle,
    body: list ? copy.dayListBody.replace('{0}', () => list) : copy.dayBody,
    tag: 'day-reminder',
  };
}

// The follow-up: the day's reminder went out, hours have passed and nothing is logged.
export function followUpPush(lang, routine) {
  const copy = copyFor(lang);
  return {
    title: routine?.name ? copy.followTitle.replace('{0}', () => routine.name) : copy.followFallbackTitle,
    body: copy.followBody,
    tag: 'day-reminder',
  };
}

// The streak guard (streak.js): `guard` is { weeks, lastDay }.
export function streakPush(lang, guard) {
  const copy = copyFor(lang);
  return {
    title: guard.weeks > 1 ? copy.streakTitle.replace('{0}', guard.weeks) : copy.streakTitleOne,
    body: guard.lastDay ? copy.streakLastBody : copy.streakBody,
    tag: 'streak',
  };
}

// The missed-workout nudge (nudge.js). Its copy is translated in the frontend packs and generated
// into nudge-copy.js, so every language the app speaks has it — unlike the strings above, which
// predate that and fall back to English. de-CH is de with ß written ss, as in the frontend
// (lib/i18n-core.js DERIVED_LOCALES).
const nudgeCopyFor = lang => {
  if (lang === 'de-CH') {
    const ch = s => s.replace(/ß/g, 'ss');
    return Object.fromEntries(Object.entries(NUDGE_COPY.de).map(([k, c]) => [k, { title: ch(c.title), lines: c.lines.map(ch) }]));
  }
  return NUDGE_COPY[lang] || NUDGE_COPY.en;
};
export function nudgePush(lang, tone, routine, iso) {
  const copy = nudgeCopyFor(lang)[NUDGE_COPY.en[tone] ? tone : 'friendly'];
  const line = copy.lines[lineIndex(iso, copy.lines.length)];
  const name = routine?.name || 'openGym';
  return { title: copy.title, body: line.replace('{0}', () => name), tag: 'nudge' };
}
