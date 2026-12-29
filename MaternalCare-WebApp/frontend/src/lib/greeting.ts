/**
 * Time-of-day greeting, on the viewer's own clock.
 *
 * This lived twice — once in Mother.tsx and once in Doctor.tsx, identical and
 * free to drift apart. One copy now, because a mother and her clinician
 * looking at the same minute should be told the same thing about it.
 *
 * The boundaries are not the ones a 24-hour clock would suggest. Evening used
 * to begin at 17:00, so the dashboard said "Good evening" at five past five in
 * the afternoon. In Bengali usage বিকাল (afternoon) runs until roughly sunset
 * and সন্ধ্যা (evening) begins there, which in Dhaka is closer to six — so
 * afternoon now holds until 18:00. The app is used in Bangladesh; the bands
 * should read the way the day is actually spoken about there.
 */
import type { Lang } from '@/i18n';

export type DayPart = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

/** Which part of the day a local hour falls in. One place decides. */
export function dayPartFor(d: Date): DayPart {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h === 12) return 'noon';
  if (h >= 13 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  return 'night';
}

const GREETING: Record<Lang, Record<DayPart, string>> = {
  en: {
    morning: 'Good morning',
    noon: 'Good noon',
    afternoon: 'Good afternoon',
    evening: 'Good evening',
    night: 'Good night',
  },
  bn: {
    morning: 'শুভ সকাল',
    noon: 'শুভ দুপুর',
    afternoon: 'শুভ বিকাল',
    evening: 'শুভ সন্ধ্যা',
    night: 'শুভ রাত্রি',
  },
};

/**
 * The closing line under the greeting.
 *
 * Keyed off the same day part, so the two can no longer disagree — at noon the
 * greeting said "Good noon" while the line beside it was the afternoon one,
 * because each function drew its own boundaries.
 *
 * It knows the hour and nothing else, so it makes no claim about her. The
 * morning one said "Everything looks calm today" above a red card, and the
 * night one told everybody to sleep on their side, which is advice for the
 * last three months of a pregnancy.
 */
const DAY_NOTE: Record<Lang, Record<DayPart, string>> = {
  en: {
    morning: 'A new day, at your own pace.',
    noon: 'A good moment to drink some water.',
    afternoon: 'A good moment to drink some water.',
    evening: 'Winding down — how has today felt?',
    night: 'Rest well tonight.',
  },
  bn: {
    morning: 'নতুন একটি দিন, নিজের মতো করে চলুন।',
    noon: 'এখন একটু পানি খেয়ে নিন।',
    afternoon: 'এখন একটু পানি খেয়ে নিন।',
    evening: 'দিন শেষ হয়ে এল। আজ কেমন লাগল?',
    night: 'আজ রাতে ভালো করে ঘুমান।',
  },
};
const ON_YOUR_SIDE: Record<Lang, string> = {
  en: 'Rest well, and go to sleep on your side tonight.',
  bn: 'ভালো করে ঘুমান, আর আজ রাতে পাশ ফিরে শোবেন।',
};

export const greetingFor = (d: Date, lang: Lang = 'en') => GREETING[lang][dayPartFor(d)];
/** `week`: her week of pregnancy, or null when there is none. */
export const dayNoteFor = (d: Date, week: number | null = null, lang: Lang = 'en') => (dayPartFor(d) === 'night' && week !== null && week >= 28
  ? ON_YOUR_SIDE[lang]
  : DAY_NOTE[lang][dayPartFor(d)]);
