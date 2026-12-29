/**
 * How often each thing is worth logging, and the words that ask for it.
 *
 * The form used to ask for everything every day, so a woman who had weighed
 * herself yesterday was told she was behind. The form, the bell, the push
 * message, the phone's panels and the widget all read this one list, so they
 * cannot disagree about what is due.
 *
 * Nothing here is a warning. A dangerous reading is the engine's business.
 */
import { atLeast } from './actions.mjs';
import { conditionsIn } from './conditions.mjs';
import { readVitals } from './engine.mjs';

const DAY = 86_400_000;
const dayNumber = (iso) => Math.round(Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) / DAY);
const isoOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/** Feeds and wet nappies are counted for a young baby; a toddler is asked neither. */
export const CHILD_ASKED = { feeds: 12, wetNappies: 24 };
/** Until this age they are worth counting every day, in months. */
const COUNT_DAILY_UNTIL = 6;

/**
 * What this woman is asked for, and every how many days. `person` is what
 * assessPerson reads: stage, week, history, conditions and newest vitals.
 */
export function cadenceFor(person = {}, { childMonths = null } = {}) {
  const { stage, week = null, postpartumDays = null, history = {}, vitals = {} } = person;
  // after a loss nobody counts anything for her
  if (stage === 'loss') return [];
  const expecting = stage === 'pregnant' || (stage === 'general' && week !== null);
  const has = new Set(conditionsIn(person.conditions || '', { pregnant: expecting, stage }).filter((c) => !c.past).map((c) => c.id));
  const now = readVitals(vitals, person);
  const high = (id) => now.some((f) => f.id === id && atLeast(f.level, 'soon'));

  const pressure = has.has('htn') || has.has('preeclampsia') || has.has('eclampsia') || (expecting && history.hadPreeclampsia) || high('bp');
  const diabetes = has.has('gdm') || high('sugar');
  // pre-eclampsia comes after week 20, and for six weeks after the birth
  const closely = (expecting && week !== null && week >= 20)
    || (stage === 'new-mother' && postpartumDays !== null && postpartumDays <= 42);

  const list = [
    { key: 'bp', every: pressure ? 1 : closely ? 3 : expecting ? 7 : 14 },
    { key: 'weight', every: expecting ? 7 : 14 },
  ];
  // it takes a meter: asked of a woman who needs one, or who has shown she has one
  if (diabetes || typeof vitals.sugar === 'number') list.push({ key: 'sugar', every: diabetes ? 1 : 14 });
  list.push({ key: 'water', every: 1 }, { key: 'sleep', every: 1 }, { key: 'mood', every: 1 });
  if (expecting && week !== null && week >= 28) list.push({ key: 'kicks', every: 1 });
  if ((stage === 'new-mother' || stage === 'parent') && childMonths !== null && childMonths < COUNT_DAILY_UNTIL) {
    list.push({ key: 'feeds', every: 1 }, { key: 'wetNappies', every: 1 });
  }
  return list;
}

/** Each with the days since it was last logged (null: never) and whether it is due. `last` is {key: 'YYYY-MM-DD'}. */
export function dueFrom(cadence, last, today) {
  return cadence.map(({ key, every }) => {
    const days = last[key] ? Math.max(0, dayNumber(today) - dayNumber(last[key])) : null;
    return { key, every, days, due: days === null || days >= every };
  });
}

/** Somebody who has stopped logging hears less: after a week not the daily ones, after two months nothing. */
const DAILY_WHILE = 7;
const GIVE_UP = 60;

/**
 * What to send a reminder about on `day`. The bell shows a thing for as long as
 * it is due; a message comes when it falls due and once each time round after
 * that, so an unlogged weight is not a message every day. `since` is a day she
 * is known to have been here, for a woman who has logged nothing yet.
 */
export function remindOn(cadence, last, day, since = null) {
  const seen = [...Object.values(last), since].filter(Boolean).map((d) => String(d).slice(0, 10)).sort().at(-1);
  const quiet = seen ? dayNumber(day) - dayNumber(seen) : Infinity;
  if (quiet > GIVE_UP) return [];
  return dueFrom(cadence, last, day)
    .filter((d) => d.due && (d.every === 1 ? quiet <= DAILY_WHILE : (d.days ?? dayNumber(day)) % d.every === 0));
}

/** The day `n` days after `iso`. */
export const dayAfter = (iso, n) => isoOf(dayNumber(iso) + n);

/* ------------------------------------------------------------- the words */

const NAMES = {
  bp: ['blood pressure', 'রক্তচাপ'], weight: ['weight', 'ওজন'], sugar: ['blood sugar', 'রক্তের গ্লুকোজ'],
  water: ['water', 'পানি'], sleep: ['sleep', 'ঘুম'], mood: ['mood', 'মন কেমন'], kicks: ['baby’s movements', 'শিশুর নড়াচড়া'],
  feeds: ['feeds', 'শিশুর খাওয়া'], wetNappies: ['wet nappies', 'ভেজা ন্যাপি'],
};
const bangla = (n) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const name = (key, lang) => NAMES[key][lang === 'bn' ? 1 : 0];
const listed = (keys, lang) => {
  const all = keys.map((k) => name(k, lang));
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${lang === 'bn' ? 'ও' : 'and'} ${all.at(-1)}`;
};
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "every 3 days", "once a week". */
export function howOften(every, lang = 'en') {
  if (lang === 'bn') return { 1: 'প্রতিদিন', 7: 'সপ্তাহে একবার', 14: 'দুই সপ্তাহে একবার' }[every] ?? `${bangla(every)} দিন পর পর`;
  return { 1: 'every day', 7: 'once a week', 14: 'once every two weeks' }[every] ?? `every ${every} days`;
}

/** One reading that is not a daily one: "It has been a week since you updated your weight". */
export function dueNote({ key, every, days }, lang = 'en') {
  const what = name(key, lang);
  if (lang === 'bn') {
    const ago = { 7: 'এক সপ্তাহ', 14: 'দুই সপ্তাহ' }[days] ?? `${bangla(days ?? 0)} দিন`;
    return {
      title: days === null ? `${what} এখনো লেখা হয়নি` : `${ago} হলো ${what} আপডেট করেননি`,
      body: `${howOften(every, lang)} আপডেট করা ভালো।`,
    };
  }
  const ago = { 1: 'a day', 7: 'a week', 14: 'two weeks' }[days] ?? `${days} days`;
  return {
    title: days === null ? `You have not logged your ${what} yet` : `It has been ${ago} since you updated your ${what}`,
    body: `It is good to update this ${howOften(every, lang)}.`,
  };
}

/** The daily ones still open today. */
export const dailyNote = (items, lang = 'en') => ({
  title: lang === 'bn' ? 'প্রতিদিন আপডেট করা ভালো' : 'Good to update every day',
  body: lang === 'bn' ? `আজ বাকি আছে: ${listed(items.map((d) => d.key), lang)}।` : `Still open today: ${listed(items.map((d) => d.key), lang)}.`,
});

/** One message for everything due, or null. */
export function reminderText(items, lang = 'en') {
  const daily = items.filter((d) => d.every === 1);
  const rest = items.filter((d) => d.every > 1);
  if (!rest.length) return daily.length ? dailyNote(daily, lang) : null;
  const bn = lang === 'bn';
  const first = rest.length === 1 ? dueNote(rest[0], lang) : {
    title: bn ? `আপডেট করার সময় হয়েছে: ${listed(rest.map((d) => d.key), lang)}` : `Time to update your ${listed(rest.map((d) => d.key), lang)}`,
    body: `${capital(rest.map((d) => `${name(d.key, lang)} ${howOften(d.every, lang)}`).join(', '))}${bn ? '।' : '.'}`,
  };
  if (!daily.length) return first;
  const also = listed(daily.map((d) => d.key), lang);
  return { title: first.title, body: `${first.body} ${bn ? `প্রতিদিনের: ${also}।` : `Every day: ${also}.`}` };
}

/** One line, for the widget. */
export const dueLine = (items, lang = 'en') => (items.length
  ? `${lang === 'bn' ? 'আজ আপডেট করা ভালো' : 'Good to update today'}: ${listed(items.map((d) => d.key), lang)}` : null);
