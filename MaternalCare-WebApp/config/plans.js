/**
 * The plans, in one place. Change a price or a limit here and every screen,
 * check and message follows.
 *
 * What no plan ever changes: the clinical rules, urgent warnings, SOS, the
 * care plan, messages and records are the same for everybody. A plan only
 * buys AI on top of them. Health answers come from the same models on every
 * paid plan: a dearer plan buys more help, never more correct help.
 *
 *   everydayPerDay   suggestions written by Haiku from her daily logs
 *   everydayGapHours the shortest time between two of them, so one busy
 *                    morning does not use up the whole day
 *   reviewsPerMonth  detailed reviews by Sonnet, which go to her doctor first
 *   explainPerDay    Haiku explaining her vaccine or exercise plan
 *   prescriptionsPerMonth  prescriptions read by Sonnet, for her to check
 *   reportsPerMonth  test reports read by Sonnet, for her to check. Many pages
 *                    each, so only the dearer plan has them
 *   callsPerMonth    calls with her doctor turned into a written summary, hers
 *                    and the doctor's together. On Free no call is, whether
 *                    or not she paid for the visit
 *   companionPerDay  her messages to the companion, answered by GPT-6 Luna
 *   visitDiscount    taken off the visit in a paid booking (not off a month of
 *                    chat): percent, perMonth times a month. maxBdt is only a
 *                    guard, above 10% of the dearest visit, so it never bites
 *   comingSoon       shown, but nobody can ask for it yet
 */
const PLANS = {
  free: {
    id: 'free', name: 'Free', priceBdt: 0, everydayPerDay: 0, everydayGapHours: 0, reviewsPerMonth: 0, explainPerDay: 0, prescriptionsPerMonth: 0, reportsPerMonth: 0, callsPerMonth: 0, companionPerDay: 0, visitDiscount: null, comingSoon: false,
  },
  care: {
    id: 'care', name: 'Care', priceBdt: 149, everydayPerDay: 3, everydayGapHours: 3, reviewsPerMonth: 2, explainPerDay: 2, prescriptionsPerMonth: 10, reportsPerMonth: 0, callsPerMonth: 2, companionPerDay: 0, visitDiscount: null, comingSoon: false,
  },
  'care-plus': {
    id: 'care-plus', name: 'Care Plus', priceBdt: 499, everydayPerDay: 6, everydayGapHours: 1, reviewsPerMonth: 8, explainPerDay: 4, prescriptionsPerMonth: 30, reportsPerMonth: 10, callsPerMonth: 8, companionPerDay: 30, visitDiscount: { percent: 10, perMonth: 2, maxBdt: 200 }, comingSoon: false,
  },
};

/** Accounts that may ask for a plan while it is still "coming soon": the people testing it. */
const testers = () => new Set((process.env.PLAN_TESTERS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
const mayBuy = (plan, email) => Boolean(plan?.priceBdt) && (!plan.comingSoon || testers().has(String(email || '').toLowerCase()));

/** Every AI call the app makes stops for the month once it has cost this much. */
const MONTHLY_BUDGET_USD = Number(process.env.AI_MONTHLY_BUDGET_USD) || 20;

/** Bumped when what is sent, or to whom, changes: she is asked again. */
const CONSENT_VERSION = '2026-12-27';
/** The companion is another company (OpenAI) and has a yes of its own. */
const COMPANION_CONSENT_VERSION = '2026-12-27';
/** So has a prescription: a photo shows whatever is printed on the paper. */
const PRESCRIPTION_CONSENT_VERSION = '2026-12-28';
/** And a test report, which says more than a prescription does. */
const REPORT_CONSENT_VERSION = '2026-12-28';

/** Anthropic's and OpenAI's rules for minors ask for more than this app has yet. */
const MIN_AGE = 18;

const planOf = (id) => PLANS[id] || PLANS.free;

/** Whole taka off one visit fee. */
const discountOn = (rule, feeBdt) => (rule ? Math.min(rule.maxBdt, Math.floor((feeBdt * rule.percent) / 100)) : 0);

module.exports = { PLANS, planOf, mayBuy, discountOn, MONTHLY_BUDGET_USD, CONSENT_VERSION, COMPANION_CONSENT_VERSION, PRESCRIPTION_CONSENT_VERSION, REPORT_CONSENT_VERSION, MIN_AGE };
