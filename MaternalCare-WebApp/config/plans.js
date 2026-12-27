/**
 * The plans, in one place. Change a price or a limit here and every screen,
 * check and message follows.
 *
 * What no plan ever changes: the clinical rules, urgent warnings, SOS, the
 * care plan, messages and records are the same for everybody. A plan only
 * buys AI on top of them.
 *
 *   everydayPerDay   suggestions written by Haiku from her daily logs
 *   everydayGapHours the shortest time between two of them, so one busy
 *                    morning does not use up the whole day
 *   reviewsPerMonth  detailed reviews by Sonnet, which go to her doctor first
 *   explainPerDay    Haiku explaining her vaccine or exercise plan
 */
const PLANS = {
  free: {
    id: 'free', name: 'Free', priceBdt: 0, everydayPerDay: 0, everydayGapHours: 0, reviewsPerMonth: 0, explainPerDay: 0,
  },
  care: {
    id: 'care', name: 'Care', priceBdt: 149, everydayPerDay: 3, everydayGapHours: 3, reviewsPerMonth: 2, explainPerDay: 2,
  },
  'care-plus': {
    id: 'care-plus', name: 'Care Plus', priceBdt: 299, everydayPerDay: 6, everydayGapHours: 1, reviewsPerMonth: 8, explainPerDay: 4,
  },
};

/** Every AI call the app makes stops for the month once it has cost this much. */
const MONTHLY_BUDGET_USD = Number(process.env.AI_MONTHLY_BUDGET_USD) || 20;

/** Bumped when what is sent, or to whom, changes: she is asked again. */
const CONSENT_VERSION = '2026-12-27';

/** Anthropic's rules for products used by minors ask for more than this app has yet. */
const MIN_AGE = 18;

const planOf = (id) => PLANS[id] || PLANS.free;

module.exports = { PLANS, planOf, MONTHLY_BUDGET_USD, CONSENT_VERSION, MIN_AGE };
