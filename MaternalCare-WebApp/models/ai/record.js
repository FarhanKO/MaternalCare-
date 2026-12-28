/**
 * The files that are sent to an AI: her last days, one entry per day.
 *
 *   gather(userId)    reads what is needed from the database
 *   everyday(facts)   the file for Haiku:  14 days, daily habits only
 *   review(facts, c)  the file for Sonnet: 30 days, with symptoms and readings
 *   companion(facts)  the file for GPT:    14 days, mood, habits, symptoms, chat
 *
 * How it is built, and why the answers can be checked:
 *   * every calendar day is there, oldest first. A day she did not log says
 *     `logged: false`, so an empty day is never read as "drank nothing"
 *   * averages and "below target" are worked out here. A model that has to do
 *     sums gets some of them wrong
 *   * today is marked `complete: false` until the evening and is left out of
 *     the averages: two glasses by breakfast is not a bad day
 *   * units and targets are written in the file, next to the numbers
 *
 * What her prescriptions say (prescribed.js) goes to Haiku and Sonnet as well,
 * once she has checked it and only while she agrees to it. GPT is not given it.
 *
 * What is in none of them: her name, her child's name, email, phone, address,
 * date of birth, due date, notes, photos, messages to people, and anything the rules
 * mark private (self-harm, violence at home, HIV, and the like). Haiku's file
 * has no words of hers at all. Sonnet's has them only for a symptom the rules
 * did not recognise, with names and numbers taken out.
 */
const clinical = require('../../clinical/index.mjs');
const db = require('../../config/db');
const userModel = require('../userModel');
const intakeModel = require('../intakeModel');
const dailyLogModel = require('../dailyLogModel');
const childLogModel = require('../childLogModel');
const childModel = require('../childModel');
const pregnancyModel = require('../pregnancyModel');
const symptomModel = require('../symptomModel');
const vitalModel = require('../vitalModel');
const riskModel = require('../riskModel');
const privacy = require('./privacy');
const prescribed = require('./prescribed');
const reported = require('./reported');
const { DAY, shift, daysBetween } = require('./dates');

const VERSION = 1;
const EVERYDAY_DAYS = 14;
const REVIEW_DAYS = 30;

/* ----------------------------------------------------------------- days */

const window = (today, n) => Array.from({ length: n }, (_, i) => shift(today, i - n + 1));

const round1 = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10) / 10);
const mean = (list) => (list.length ? round1(list.reduce((a, b) => a + b, 0) / list.length) : null);

/** Average of each figure over the complete days that have it, with how many days that was. */
function averages(days, fields) {
  const out = {};
  for (const f of fields) {
    const values = days.filter((d) => d.logged && d.complete && d[f] !== null && d[f] !== undefined).map((d) => d[f]);
    if (values.length) out[f] = { average: mean(values), days: values.length };
  }
  return out;
}

/** Below, around or above the target, decided here so nobody has to judge it. */
function against(avg, targets) {
  for (const [f, a] of Object.entries(avg)) {
    const t = targets[f];
    if (!t) continue;
    const [lo, hi] = Array.isArray(t) ? t : [t, null];
    a.comparedToTarget = a.average < lo * 0.95 ? 'below' : hi !== null && a.average > hi * 1.05 ? 'above' : 'on target';
  }
  return avg;
}

/* ---------------------------------------------------------------- about */

/** The foods people here are commonly allergic to, as she may write them. */
const ALLERGENS = {
  milk: /milk|dairy|lactose|cheese|yog(h)?urt|দুধ|দই|dudh/i,
  egg: /\beggs?\b|ডিম|\bdim\b/i,
  peanut: /peanut|ground ?nut|বাদাম|badam/i,
  'tree nuts': /\bnuts?\b|cashew|almond|walnut|pistachio|বাদাম|badam/i,
  fish: /\bfish|hilsa|ilish|মাছ|ইলিশ|\bmach\b/i,
  shellfish: /shrimp|prawn|crab|shell ?fish|sea ?food|চিংড়ি|কাঁকড়া|chingri/i,
  beef: /\bbeef|red meat|গরুর মাংস|gorur/i,
  wheat: /wheat|gluten|coeliac|celiac|গম|আটা/i,
  soy: /\bsoy|সয়াবিন/i,
  sesame: /sesame|তিল/i,
  eggplant: /egg ?plant|brinjal|aubergine|বেগুন|begun/i,
  lentils: /lentil|\bdal\b|legume|ডাল/i,
};
const NOT_FOOD = /penicillin|amoxicillin|antibiotic|sulf|sulph|aspirin|nsaid|ibuprofen|medicine|drug|dust|pollen|latex|cat\b|dog\b|cold|ঔষধ|ওষুধ|ধুলা|পেনিসিলিন/i;
const NONE = /^\s*(none|no|nil|n\/a|na|nothing|not known|নেই|না|নাই|-)?\s*[.।]?\s*$/i;

/** { foods, clear }: which foods to leave out, and whether all she wrote was understood. */
function allergyFoods(text) {
  if (NONE.test(String(text || ''))) return { foods: [], clear: true };
  const foods = new Set();
  let clear = true;
  for (const part of String(text).split(/[,;/&\n]|\band\b|এবং|ও /i).filter((p) => p.trim())) {
    const hits = Object.entries(ALLERGENS).filter(([, re]) => re.test(part)).map(([k]) => k);
    hits.forEach((h) => foods.add(h));
    if (!hits.length && !NOT_FOOD.test(part) && !NONE.test(part)) clear = false;
  }
  return { foods: [...foods], clear };
}

/** Conditions that change what she may eat or drink: that is her clinician's to say. */
const DIET = new Set(['gdm', 'kidney', 'liver', 'heart', 'hyperemesis', 'icp', 'preeclampsia', 'eclampsia', 'transplant']);
const FLUIDS = new Set(['kidney', 'heart', 'preeclampsia', 'eclampsia', 'hyperemesis', 'pulm_htn', 'liver']);

/**
 * What the everyday AI may talk about for her. Decided by rule, before it is
 * asked, so a subject that needs a clinician never reaches it.
 */
function topicsFor(facts, { openConcern = false } = {}) {
  const now = facts.conditions.filter((c) => !c.past);
  const topics = new Set(['sleep', 'rest', 'mood', 'daily routine']);
  if (!now.some((c) => FLUIDS.has(c.id))) topics.add('water');
  if (!openConcern && facts.allergy.clear && !now.some((c) => DIET.has(c.id))) topics.add('food');
  const birthWeeks = facts.daysSinceBirth === null ? null : facts.daysSinceBirth / 7;
  const healing = facts.stage === 'new-mother' && (birthWeeks === null || birthWeeks < 8);
  if (!openConcern && !healing && !now.some((c) => c.move) && facts.multiples !== true) topics.add('gentle movement');
  if (facts.stage === 'pregnant') topics.add('getting ready for the birth');
  if (facts.stage === 'planning') topics.add('getting ready for pregnancy');
  if (facts.child) topics.add('time with the child').add('child sleep routine');
  return [...topics];
}

const STAGE_WORDS = {
  pregnant: 'pregnant', 'new-mother': 'has a baby', parent: 'has a young child', planning: 'planning a pregnancy', loss: 'recovering after a pregnancy loss', general: 'looking after her own health',
};
const ageBand = (age) => (age === null ? null : age < 25 ? '18-24' : age < 30 ? '25-29' : age < 35 ? '30-34' : age < 40 ? '35-39' : '40 or over');

function ageInYears(user) {
  if (user.dob) {
    const years = Math.floor((Date.now() - Date.parse(`${String(user.dob).slice(0, 10)}T00:00:00Z`)) / (365.25 * DAY));
    if (years > 0 && years < 100) return years;
  }
  return Number(user.age) > 0 ? Number(user.age) : null;
}

/** Usual hours of sleep by age, naps included: the same ranges as the app's screens. */
const childSleep = (m) => (m < 4 ? [14, 17] : m < 12 ? [12, 16] : m < 36 ? [11, 14] : m < 72 ? [10, 13] : [9, 12]);
const TARGETS = { waterLitres: 2, sleepHours: [7, 9] };

/* --------------------------------------------------------------- gather */

async function gather(userId) {
  const user = await userModel.find(userId);
  if (!user) return null;
  const stage = user.stage || 'general';
  const today = dailyLogModel.todayISO();
  const from = shift(today, 1 - REVIEW_DAYS);
  const [pregnancy, child, language, logs, symptoms, symptomDays, readings, who, prescriptions, reports] = await Promise.all([
    pregnancyModel.ongoing(user),
    childModel.shownFor(user) ? childModel.forUser(userId) : null,
    userModel.language(userId),
    dailyLogModel.history(userId, REVIEW_DAYS),
    symptomModel.all(userId),
    db.sql('SELECT date, name, intensity, day_number, child_id FROM symptom_days WHERE user_id = $1 AND date >= $2 ORDER BY date', [userId, from]),
    vitalModel.history(userId, 120),
    privacy.identityOf(userId),
    prescribed.load(userId),
    reported.load(userId),
  ]);
  const [childLogs, childSymptoms, daysSinceBirth, risk] = await Promise.all([
    child ? childLogModel.history(child.id, REVIEW_DAYS) : [],
    child ? symptomModel.forChild(child.id) : [],
    stage === 'pregnant' ? null : riskModel.postpartumDays(userId),
    riskModel.forUser(user, { pregnancy, lang: 'en', symptoms }),
  ]);
  const history = intakeModel.historyFor(user);
  const inWindow = (r) => r.date >= from && r.date <= today;
  return {
    user, stage, today, language: language === 'bn' ? 'bn' : 'en', who,
    todayComplete: !childLogModel.stillToday(today),
    age: ageInYears(user),
    pregnancy: pregnancy ? { week: pregnancy.week, trimester: pregnancy.trimester } : null,
    daysSinceBirth: ['new-mother', 'parent', 'loss'].includes(stage) ? daysSinceBirth : null,
    conditions: clinical.conditionsIn(user.conditions, { pregnant: stage === 'pregnant', stage }),
    allergy: allergyFoods(user.allergies),
    multiples: stage === 'pregnant' && ['twins', 'triplets'].includes(history.multiples),
    history,
    prescriptions,
    reports,
    logs: logs.filter(inWindow),
    readings: readings.filter(inWindow),
    symptoms,
    symptomDays: symptomDays.filter((d) => d.child_id === null),
    assessment: risk.raw,
    child: child ? {
      id: child.id,
      ageMonths: child.ageMonths,
      feeding: child.feeding || null,
      logs: childLogs.filter(inWindow),
      symptoms: childSymptoms,
      symptomDays: symptomDays.filter((d) => d.child_id === child.id),
      assessment: clinical.assessChild({ ageMonths: child.ageMonths, symptoms: childSymptoms, log: childLogs.find((l) => l.date === today) || {} }),
    } : null,
  };
}

/* ------------------------------------------------------------- everyday */

const MOTHER_FIELDS = ['mood', 'waterLitres', 'sleepHours'];
const CHILD_FIELDS = ['mood', 'sleepHours', 'feeds'];

/** One entry per calendar day, whether she logged it or not. */
function dayList(facts, logs, fields, n) {
  const byDate = new Map(logs.map((l) => [l.date, l]));
  return window(facts.today, n).map((date) => {
    const log = byDate.get(date);
    const has = log && fields.some((f) => log[f] !== undefined && log[f] !== null);
    const day = { date, daysAgo: daysBetween(date, facts.today), logged: Boolean(has) };
    if (!has) return day;
    day.complete = date !== facts.today || facts.todayComplete;
    for (const f of fields) day[f] = typeof log[f] === 'number' ? round1(log[f]) : log[f] ?? null;
    return day;
  });
}

const summaryOf = (days, targets, fields) => ({
  last7Days: against(averages(days.slice(-7), fields), targets),
  previous7Days: against(averages(days.slice(-14, -7), fields), targets),
});

function everyday(facts, { topics, covered = [] }) {
  const days = dayList(facts, facts.logs, MOTHER_FIELDS, EVERYDAY_DAYS);
  const record = {
    recordVersion: VERSION,
    purpose: 'everyday wellbeing suggestions',
    answerLanguage: facts.language === 'bn' ? 'Bangla' : 'English',
    today: facts.today,
    about: {
      situation: STAGE_WORDS[facts.stage] || STAGE_WORDS.general,
      ageBand: ageBand(facts.age),
      ...(facts.pregnancy ? { pregnancyWeek: facts.pregnancy.week, trimester: facts.pregnancy.trimester } : {}),
      ...(facts.stage === 'new-mother' && facts.daysSinceBirth !== null ? { weeksSinceBirth: Math.floor(facts.daysSinceBirth / 7) } : {}),
      country: 'Bangladesh',
    },
    topicsAllowed: topics,
    topicsAlreadyCovered: covered,
    ...(topics.includes('food') && facts.allergy.foods.length ? { neverSuggestTheseFoods: facts.allergy.foods } : {}),
    units: { waterLitres: 'litres in the day', sleepHours: 'hours in the 24 hours' },
    targets: { waterLitres: TARGETS.waterLitres, sleepHours: { from: 7, to: 9 } },
    her: { days, summary: summaryOf(days, TARGETS, ['waterLitres', 'sleepHours']) },
  };
  const toldToTake = prescribed.forEveryday(facts.prescriptions || [], facts.who, facts.today);
  if (toldToTake) record.fromHerDoctor = toldToTake;
  const foods = topics.includes('food') ? reported.goodFoods(facts.reports || []) : [];
  if (foods.length) record.goodFoodsForHer = foods;
  if (facts.child) {
    const range = childSleep(facts.child.ageMonths);
    const childDays = dayList(facts, facts.child.logs, CHILD_FIELDS, EVERYDAY_DAYS);
    record.units.feeds = 'feeds in the 24 hours';
    record.child = {
      ageMonths: facts.child.ageMonths,
      targets: { sleepHours: { from: range[0], to: range[1], includes: 'naps' } },
      days: childDays,
      summary: summaryOf(childDays, { sleepHours: range }, ['sleepHours', 'feeds']),
    };
  }
  return record;
}

/** Days with something in them this last week: too few, and there is nothing to be right about. */
const loggedDays = (record) => record.her.days.slice(-7).filter((d) => d.logged).length
  + (record.child ? record.child.days.slice(-7).filter((d) => d.logged).length : 0);

/* --------------------------------------------------------------- review */

/**
 * Something the rules would keep from a guardian, or words near it. The rules
 * mark what they recognise; this catches her own words for the same things,
 * so an unrecognised one stays here too.
 */
const TOUCHY = /suicid|self.?harm|harm (my|her)|kill|\bdie\b|dying|\bdead\b|beat(s|en|ing)?\b|\bhit(s|ting)?\b|abus|rape|violen|threat|husband|in.?laws|mother in law|\bhiv\b|\baids\b|syphilis|\bsti\b|\bstd\b|voices|মরতে|মরে|আত্মহত্যা|নির্যাতন|মারধর|মারে|স্বামী|শাশুড়ি|ধর্ষণ|এইচআইভি|সিফিলিস|\bmor(te|e)\b|\bmare\b|shami|sami\b|shashuri|nirjaton/i;
const isPrivate = (judged) => judged.signs.some((s) => s.sign.private) || (!judged.known && TOUCHY.test(judged.name));

/** What a symptom is called in the file: the rules' own name for it, or her words made safe. */
function labelOf(judged, who) {
  if (judged.known) return judged.signs.map((s) => s.sign.label).join(' + ');
  return `her words: ${privacy.scrub(judged.name, who).slice(0, 80)}`;
}

const READINGS = [
  ['heartRate', 'heart_bpm'], ['temperature', 'temp_c'], ['fastingSugar', 'sugar'], ['weightKg', 'weight_kg'], ['babyHeartRate', 'fetal_bpm'],
];

function review(facts, { who, reasons, urgency }) {
  const child = who === 'child' ? facts.child : null;
  const ctx = child ? { ageMonths: child.ageMonths } : { stage: facts.stage, week: facts.pregnancy?.week, postpartumDays: facts.daysSinceBirth };
  const fields = child ? ['mood', 'sleepHours', 'feeds', 'wetNappies', 'tempC'] : [...MOTHER_FIELDS, ...(facts.stage === 'pregnant' ? ['kicks'] : [])];
  const days = dayList(facts, child ? child.logs : facts.logs, fields, REVIEW_DAYS);
  const byDate = new Map(days.map((d) => [d.date, d]));

  for (const s of child ? child.symptomDays : facts.symptomDays) {
    const day = byDate.get(s.date);
    if (!day) continue;
    const judged = clinical.judge({ name: s.name, intensity: s.intensity, daysPresent: s.day_number }, ctx, who);
    if (isPrivate(judged)) continue;
    (day.symptoms ??= []).push({
      name: labelOf(judged, facts.who), strength: { mild: 'mild', mid: 'moderate', high: 'strong', severe: 'severe' }[s.intensity] || 'moderate', dayNumber: s.day_number, ruleLevel: LEVEL_WORDS[judged.level],
    });
  }
  if (!child) {
    for (const r of facts.readings) {
      const day = byDate.get(r.date);
      if (!day) continue;
      const out = {};
      if (r.systolic !== null || r.diastolic !== null) out.bloodPressure = `${r.systolic ?? '?'}/${r.diastolic ?? '?'}`;
      for (const [name, col] of READINGS) if (r[col] !== null && r[col] !== undefined && (col !== 'fetal_bpm' || facts.stage === 'pregnant')) out[name] = round1(r[col]);
      if (Object.keys(out).length) (day.readings ??= []).push(out);
    }
  }

  const h = facts.history;
  // a child's review is about the child; her prescriptions are hers
  const papers = child ? null : prescribed.forReview(facts.prescriptions || [], facts.who);
  const tests = child ? null : reported.forReview(facts.reports || [], facts.who);
  return {
    recordVersion: VERSION,
    purpose: 'a review for her own doctor, who reads it before anyone else does',
    messageLanguage: facts.language === 'bn' ? 'Bangla' : 'English',
    today: facts.today,
    patient: child ? { who: 'child', ageMonths: child.ageMonths, feeding: child.feeding } : {
      who: 'the woman herself',
      ageYears: facts.age,
      situation: STAGE_WORDS[facts.stage] || STAGE_WORDS.general,
      ...(facts.pregnancy ? { pregnancyWeek: facts.pregnancy.week, trimester: facts.pregnancy.trimester, moreThanOneBaby: facts.multiples } : {}),
      ...(facts.daysSinceBirth !== null && facts.stage !== 'parent' ? { daysSinceBirth: facts.daysSinceBirth } : {}),
      conditions: facts.conditions.filter((c) => !c.private).map((c) => ({ name: c.en, when: c.past ? 'in the past' : 'now' })),
      pastComplications: facts.stage === 'pregnant' ? [
        h.hadPreeclampsia && 'pre-eclampsia', h.hadGdm && 'gestational diabetes', h.hadPreterm && 'early birth', h.hadCsection && 'caesarean', h.hadStillbirth && 'stillbirth', h.hadMiscarriage && 'miscarriage',
      ].filter(Boolean) : [],
      country: 'Bangladesh',
    },
    ...(papers ? { prescriptions: papers } : {}),
    ...(tests ? { testResults: tests } : {}),
    leftOut: 'Anything she logged that is private is kept by the app for her doctor and is not in this file. Do not conclude that something is absent because it is not here.',
    whyThisReview: reasons.map((r) => r.text),
    appRulesSay: LEVEL_WORDS[urgency],
    units: {
      bloodPressure: 'mmHg', fastingSugar: 'mg/dL, fasting', temperature: '°C', tempC: '°C', heartRate: 'beats a minute', babyHeartRate: 'beats a minute', waterLitres: 'litres in the day', sleepHours: 'hours in the 24 hours', kicks: 'baby movements she counted that day', dayNumber: 'which day in a row she said it was',
    },
    days,
  };
}

const LEVEL_WORDS = {
  emergency: 'go to hospital now', today: 'be seen today', check: 'not recognised: show a health worker today or tomorrow', soon: 'be seen this week', watch: 'look after it at home', none: 'nothing urgent',
};

/* ------------------------------------------------------------ companion */

const COMPANION_DAYS = 14;
const HARD_MOODS = new Set(['Sad', 'Anxiety', 'Stress', 'Angry']);
const STRENGTH = { mild: 'mild', mid: 'moderate', high: 'strong', severe: 'severe' };
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (iso) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
const PARTS = [[5, 'middle of the night'], [12, 'morning'], [17, 'afternoon'], [21, 'evening'], [24, 'late evening']];
const partOfDay = (hour) => PARTS.find(([until]) => hour < until)[1];
const hourInDhaka = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false })) % 24;
const CHANGES = { less: 'less than the week before', more: 'more than the week before', same: 'about the same as the week before' };
const COMPANION_LEFT_OUT = 'Measurements, conditions, and anything private she logged are not in this file. Do not conclude that something is absent because it is not here.';

/** How this week's average moved, said in words so that nobody has to subtract. */
function changes(now, before, steps) {
  const out = {};
  for (const [f, step] of Object.entries(steps)) {
    if (!now[f] || !before[f] || now[f].days < 2 || before[f].days < 2) continue;
    const d = now[f].average - before[f].average;
    out[f] = CHANGES[Math.abs(d) < step ? 'same' : d < 0 ? 'less' : 'more'];
  }
  return out;
}

/** { name, strength, dayNumber, appRuleSays } for each symptom of one person, by date. Private ones are left out. */
function symptomsByDate(rows, ctx, who, identity) {
  const out = new Map();
  for (const s of rows) {
    const judged = clinical.judge({ name: s.name, intensity: s.intensity, daysPresent: s.day_number }, ctx, who);
    if (isPrivate(judged)) continue;
    const list = out.get(s.date) || [];
    list.push({ name: labelOf(judged, identity), strength: STRENGTH[s.intensity] || 'moderate', dayNumber: s.day_number, appRuleSays: LEVEL_WORDS[judged.level] });
    out.set(s.date, list);
  }
  return out;
}

/**
 * The companion's file. Everything about one day is in that day's entry: her
 * mood, sleep, water and symptoms, the child's day, and what the two of them
 * wrote to each other. `lately` is the same days added up, because a small
 * model that counts for itself counts wrong.
 *
 *   chat   earlier messages, names already taken out: [{ date, from, text }]
 *
 * Blood pressure and other measurements are left out on purpose: they do not
 * help to comfort her, and explaining them is her doctor's work.
 */
function companion(facts, { chat = [], hour = hourInDhaka() } = {}) {
  const herCtx = { stage: facts.stage, week: facts.pregnancy?.week, postpartumDays: facts.daysSinceBirth };
  const hers = symptomsByDate(facts.symptomDays, herCtx, 'mother', facts.who);
  const own = dayList(facts, facts.logs, MOTHER_FIELDS, COMPANION_DAYS);
  const child = facts.child;
  const childSymptoms = child ? symptomsByDate(child.symptomDays, { ageMonths: child.ageMonths }, 'child', facts.who) : new Map();
  const childDays = child ? dayList(facts, child.logs, CHILD_FIELDS, COMPANION_DAYS) : [];

  const days = own.map((d, i) => {
    const { logged, ...rest } = d;
    const day = { date: d.date, weekday: weekday(d.date), ...rest, logged: logged || hers.has(d.date) };
    if (hers.has(d.date)) day.symptoms = hers.get(d.date);
    const c = childDays[i];
    if (c && (c.logged || childSymptoms.has(d.date))) {
      day.child = {};
      for (const f of CHILD_FIELDS) if (c[f] !== null && c[f] !== undefined) day.child[f] = c[f];
      if (childSymptoms.has(d.date)) day.child.symptoms = childSymptoms.get(d.date);
    }
    const said = chat.filter((m) => m.date === d.date).map(({ from, text }) => ({ from, text }));
    if (said.length) day.chat = said;
    return day;
  });

  const week = summaryOf(own, TARGETS, ['waterLitres', 'sleepHours']);
  const moods = {};
  for (const d of own.slice(-7)) if (d.mood) moods[d.mood] = (moods[d.mood] || 0) + 1;
  let hardDays = 0;
  for (const d of [...own].reverse()) {
    if (!d.mood) { if (d.daysAgo === 0) continue; break; }
    if (!HARD_MOODS.has(d.mood)) break;
    hardDays += 1;
  }
  // one line for each symptom that was there today or yesterday
  const going = new Map();
  for (const d of days.slice(-2)) for (const s of d.symptoms || []) going.set(s.name, s);
  const told = facts.assessment.findings.filter((f) => !f.private).map((f) => f.level);

  return {
    recordVersion: VERSION,
    purpose: 'so that the companion knows how her days have been',
    now: { date: facts.today, weekday: weekday(facts.today), partOfDay: partOfDay(hour) },
    about: {
      situation: STAGE_WORDS[facts.stage] || STAGE_WORDS.general,
      ageBand: ageBand(facts.age),
      ...(facts.pregnancy ? { pregnancyWeek: facts.pregnancy.week, trimester: facts.pregnancy.trimester } : {}),
      ...(facts.stage === 'pregnant' && typeof facts.history.firstPregnancy === 'boolean' ? { firstPregnancy: facts.history.firstPregnancy } : {}),
      ...(facts.stage === 'new-mother' && facts.daysSinceBirth !== null ? { weeksSinceBirth: Math.floor(facts.daysSinceBirth / 7) } : {}),
      ...(child ? { childAgeMonths: child.ageMonths } : {}),
      country: 'Bangladesh',
    },
    units: { waterLitres: 'litres in the day', sleepHours: 'hours in the 24 hours', dayNumber: 'which day in a row she said it was', ...(child ? { feeds: 'feeds in the 24 hours' } : {}) },
    targets: { waterLitres: TARGETS.waterLitres, sleepHours: { from: 7, to: 9 } },
    lately: {
      daysLoggedInLast7: days.slice(-7).filter((d) => d.logged).length,
      averages: week,
      thisWeek: changes(week.last7Days, week.previous7Days, { sleepHours: 0.5, waterLitres: 0.3 }),
      moodsInLast7Days: moods,
      hardMoodDaysInARow: hardDays,
      symptomsNow: [...going.values()],
      appHasToldHer: told.length ? LEVEL_WORDS[clinical.worst(told)] : LEVEL_WORDS.none,
    },
    days,
    leftOut: COMPANION_LEFT_OUT,
  };
}

/** The app's own words. "Happy" in the file is a mood, even when it is also her name. */
const KNOWN = new Set([
  ...dailyLogModel.MOODS, ...childLogModel.MOODS, ...Object.values(STAGE_WORDS), ...Object.values(LEVEL_WORDS), ...Object.keys(ALLERGENS),
  ...['mother', 'child'].flatMap((w) => clinical.allSigns(w).map((s) => s.label)), ...clinical.CONDITIONS.map((c) => c.en),
  'Bangladesh', 'Bangla', 'English', 'sleep', 'rest', 'mood', 'daily routine', 'water', 'food', 'gentle movement',
  'getting ready for the birth', 'getting ready for pregnancy', 'time with the child', 'child sleep routine',
  ...WEEKDAYS, ...PARTS.map(([, p]) => p), ...Object.values(CHANGES), ...Object.values(STRENGTH), COMPANION_LEFT_OUT,
]);

module.exports = {
  KNOWN, VERSION, EVERYDAY_DAYS, REVIEW_DAYS, MOTHER_FIELDS, CHILD_FIELDS, TARGETS, LEVEL_WORDS, ALLERGENS,
  gather, everyday, review, companion, loggedDays, topicsFor, isPrivate, labelOf, allergyFoods, childSleep, shift, daysBetween, ageInYears,
};
