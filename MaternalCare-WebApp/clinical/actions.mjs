/**
 * How fast something needs a clinician, and what to say about it.
 *
 * `check` is for words the library does not recognise. It ranks above "this
 * week" on purpose: not knowing what something is can never be a reason to
 * tell someone to look after it at home.
 */
export const RANK = {
  none: 0, watch: 1, soon: 2, check: 3, today: 4, emergency: 5,
};
export const worst = (levels) => levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'none');
export const atLeast = (level, floor) => RANK[level] >= RANK[floor];

export const URGENCY = {
  en: {
    emergency: { label: 'Go to hospital now', text: 'Do not wait to see if it passes. If you cannot get there, call 999.' },
    today: { label: 'Be seen today', text: 'Contact your doctor, clinic or maternity unit today. If you cannot reach anyone, go to the nearest hospital.' },
    check: { label: 'Show a health worker today or tomorrow', text: 'We don’t recognise this one, so we can’t say it is safe to leave. If it is severe, sudden or getting worse, go now.' },
    soon: { label: 'See a health worker this week', text: 'Not an emergency today. Go sooner if it gets worse.' },
    watch: { label: 'Look after it at home', text: 'Keep an eye on it, and be seen if it lasts, worsens or worries you.' },
    none: { label: 'Nothing urgent logged', text: '' },
  },
  bn: {
    emergency: { label: 'এখনই হাসপাতালে যান', text: 'কমে যায় কি না দেখার জন্য অপেক্ষা করবেন না। যেতে না পারলে ৯৯৯-এ কল করুন।' },
    today: { label: 'আজই ডাক্তার দেখান', text: 'আজই ডাক্তার, ক্লিনিক বা মাতৃসেবা কেন্দ্রে যোগাযোগ করুন। কাউকে না পেলে কাছের হাসপাতালে যান।' },
    check: { label: 'আজ বা কালকের মধ্যে স্বাস্থ্যকর্মীকে দেখান', text: 'এটি আমরা চিনতে পারিনি, তাই বাড়িতে রাখা নিরাপদ বলতে পারছি না। তীব্র, হঠাৎ বা বাড়তে থাকলে এখনই যান।' },
    soon: { label: 'এই সপ্তাহে স্বাস্থ্যকর্মীকে দেখান', text: 'আজ জরুরি নয়। বাড়লে আগেই যান।' },
    watch: { label: 'বাড়িতে যত্ন নিন', text: 'নজর রাখুন। না কমলে, বাড়লে বা চিন্তা হলে দেখান।' },
    none: { label: 'জরুরি কিছু নেই', text: '' },
  },
};

/**
 * The highest a wellbeing score may read while something this urgent is
 * unanswered. Good sleep and enough water used to average a bleed away: a
 * mother bleeding heavily scored 84, "Doing well".
 */
export const SCORE_CAP = {
  emergency: 20, today: 45, check: 65, soon: 75, watch: 100, none: 100,
};

/** How much one entry weighs on that score: how bad, how long, how urgent. */
const WEIGHT = { mild: 5, mid: 10, high: 17, severe: 25 };
const URGENT_WEIGHT = { emergency: 40, today: 20, check: 8, soon: 8, watch: 0, none: 0 };
export const burden = (intensity, days, level) => (WEIGHT[intensity] || 10)
  * Math.min(2, 1 + (Math.max(1, days || 1) - 1) * 0.12) + URGENT_WEIGHT[level];

export const HELPLINES = [
  { id: 'emergency', number: '999', en: 'Emergency: ambulance, police, fire', bn: 'জরুরি সেবা: অ্যাম্বুলেন্স, পুলিশ, ফায়ার সার্ভিস' },
  { id: 'violence', number: '109', en: 'Violence against women and children', bn: 'নারী ও শিশু নির্যাতন প্রতিরোধ' },
  { id: 'child', number: '1098', en: 'Child helpline', bn: 'চাইল্ড হেল্পলাইন' },
  { id: 'emotional', number: '09612-119911', en: 'Kaan Pete Roi: emotional support', bn: 'কান পেতে রই: মানসিক সহায়তা' },
];

/** Openings that only say again what the heading above them says. */
const REPEATS = /^(?:Have it checked by a clinician today|See a doctor today|Contact your doctor today|Go to hospital now)\.\s+(?=\S)|^(?:আজই ডাক্তার দেখান|আজই ডাক্তারকে জানান|এখনই হাসপাতালে যান)।\s+(?=\S)/;
/** Advice as shown under "Be seen today" or "Go to hospital now": only what the heading has not said. */
export const afterHeading = (text) => String(text || '').replace(REPEATS, '');

export const urgency = (level, lang) => (URGENCY[lang === 'bn' ? 'bn' : 'en'][level] || URGENCY.en[level]);
