/**
 * Guidance Model — the personalised nutrition, movement and lifestyle plan.
 *
 * What this replaces
 * ------------------
 * There were two things standing in for this feature, and both were fiction.
 *
 * `riskModel` carried three hardcoded arrays of four tips, keyed only by risk
 * level, so every mother at "medium" read the same four sentences whether she
 * was in week 9 or week 39, whether her score came from blood pressure or from
 * blood sugar, and whether or not she had gestational diabetes on her record.
 *
 * The mother's dashboard carried a "Nutrition today — % of daily goal" panel
 * reading Folate 92%, Iron 78%, Calcium 85%. The app has never had any food
 * logging of any kind. Those numbers could not have been measured, and a bar
 * chart is a claim of measurement; a mother reading "Iron 78%" would believe
 * something about her own body that nothing in this system knows.
 *
 * What this is
 * ------------
 * A deterministic rule engine, not a language model. Every line it emits is
 * traceable to a rule and to the reading that fired it, which is why each item
 * carries a `why` naming that reading. That is the difference between advice
 * and personalised advice, and it is the part a mother — or an examiner — can
 * actually check.
 *
 * The numeric targets follow published maternal guidance (WHO antenatal care
 * recommendations, the IOM gestational weight gain ranges the pregnancy model
 * already uses, and the widely published RNI/RDA figures for pregnancy). They
 * are stated as targets, never as intake, because intake is not something this
 * app can see.
 *
 * Safety
 * ------
 * The engine will not prescribe exercise to a high-risk profile. Activity is
 * the one domain here where following generic advice can do direct harm, so
 * above the medium band it hands the decision to her obstetrician and offers
 * only what is safe under any circumstance.
 */
const clinical = require('../clinical/index.mjs');
const userModel = require('./userModel');
const childModel = require('./childModel');
const pregnancyModel = require('./pregnancyModel');
const vitalModel = require('./vitalModel');
const dailyLogModel = require('./dailyLogModel');
const symptomModel = require('./symptomModel');
const riskModel = require('./riskModel');
const intakeModel = require('./intakeModel');
const strings = require('./i18n/guidance');

/* ------------------------------------------------------------ constants */

/**
 * Daily nutrient targets by life stage.
 *
 * `key` is stable so the client can style an entry without matching on its
 * label, and `why` explains what the nutrient is for at this stage rather than
 * repeating the number in words.
 */
const TARGETS = {
  planning: [
    { key: 'folate', label: 'Folic acid', amount: '400 µg', why: 'Started before conception, it lowers the chance of neural tube defects — the window closes early, often before a pregnancy is known.' },
    { key: 'iron', label: 'Iron', amount: '18 mg', why: 'Building stores now makes the demands of a pregnancy easier to meet later.' },
    { key: 'iodine', label: 'Iodine', amount: '150 µg', why: 'Needed for the baby’s brain development from the earliest weeks.' },
  ],
  pregnant: [
    { key: 'folate', label: 'Folic acid', amount: '600 µg', why: 'Supports the baby’s spinal cord and brain, and your own rising red-cell production.' },
    { key: 'iron', label: 'Iron', amount: '27 mg', why: 'Your blood volume rises by nearly half; iron is what carries oxygen across it.' },
    { key: 'calcium', label: 'Calcium', amount: '1,000 mg', why: 'The baby’s skeleton is built from it. Where the diet falls short, it comes out of your bones.' },
    { key: 'protein', label: 'Protein', amount: '1.1 g per kg', why: 'The raw material for the baby’s tissue and for the placenta.' },
    { key: 'iodine', label: 'Iodine', amount: '220 µg', why: 'Thyroid hormones drive the baby’s brain development throughout.' },
    { key: 'dha', label: 'Omega-3 (DHA)', amount: '200–300 mg', why: 'Concentrated in the baby’s brain and retina, most of it laid down in the third trimester.' },
  ],
  'new-mother': [
    { key: 'energy', label: 'Extra energy', amount: '+450–500 kcal', why: 'What producing milk costs, on top of what you needed before you were pregnant.' },
    { key: 'fluid', label: 'Fluid', amount: '3 L', why: 'Milk is mostly water. Thirst while feeding is the body asking plainly.' },
    { key: 'calcium', label: 'Calcium', amount: '1,000 mg', why: 'Breastfeeding draws on your own stores if the diet does not cover it.' },
    { key: 'iron', label: 'Iron', amount: '9–18 mg', why: 'Replacing what the birth cost, particularly after heavy bleeding.' },
    { key: 'protein', label: 'Protein', amount: '+25 g', why: 'Recovery from the birth, and the milk itself.' },
  ],
  parent: [
    { key: 'iron', label: 'Iron (your child)', amount: '7–10 mg', why: 'The commonest deficiency in young children here, and it affects how they learn.' },
    { key: 'vitamin-a', label: 'Vitamin A', amount: 'Per the EPI schedule', why: 'Given as a capsule every six months from nine months — it runs on the vaccination card.' },
    { key: 'calcium', label: 'Calcium', amount: '500–700 mg', why: 'Bone laid down in the first years sets the ceiling for later.' },
  ],
};
/* after a loss: what the body lost, and nothing about a baby */
TARGETS.loss = [
  { key: 'iron', label: 'Iron', amount: '18 mg, more if prescribed', why: 'Replaces what the bleeding cost.' },
  { key: 'protein', label: 'Protein', amount: '1 g per kg', why: 'What your body heals with.' },
  { key: 'fluid', label: 'Fluid', amount: '2 L', why: 'Bleeding and fever both take water with them.' },
];
TARGETS.general = [
  { key: 'iron', label: 'Iron', amount: '18 mg', why: 'Many women here run low without knowing it.' },
  { key: 'calcium', label: 'Calcium', amount: '1,000 mg', why: 'Keeps the bone you have.' },
  { key: 'protein', label: 'Protein', amount: '0.8 g per kg', why: 'Keeps muscle, at any age.' },
];

/** Extra energy a pregnancy costs, by trimester. Not a target in trimester 1. */
const ENERGY_BY_TRIMESTER = {
  1: { amount: 'no extra', why: 'A common surprise: the first trimester needs no extra energy at all. "Eating for two" starts later, and not by much.' },
  2: { amount: '+340 kcal', why: 'Roughly a substantial snack — not a second dinner.' },
  3: { amount: '+450 kcal', why: 'The baby gains most of its weight now, and that has to come from somewhere.' },
};

/** Litres of fluid a day, by stage. */
const STAGE_WORDS = {
  'new-mother': 'your recovery after the birth', loss: 'your recovery', parent: 'looking after a young child',
  planning: 'planning a pregnancy', pregnant: 'your pregnancy',
};

/** "blood pressure", "high blood pressure" and "high blood pressure" is one reason, not three. */
const withoutRepeats = (list) => {
  const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  return list.filter((s, i) => !list.some((t, j) => j !== i && key(t).includes(key(s))
    && (key(t) !== key(s) || j < i)));
};

const FLUID_TARGET = {
  pregnant: 2.5, 'new-mother': 3, planning: 2, loss: 2, parent: 2, general: 2,
};

/* -------------------------------------------------------------- helpers */

/*
 * Language. The rules below are written in English, which is also the key each
 * sentence is translated by (models/i18n/guidance.js). A sentence without a
 * hole in it is translated once, at the end of build(). One with a reading in
 * it is tagged t`…`, so the reading can stand where Bangla puts it.
 */

/** One item of advice. `why` must name the reading that produced it. */
function item(domain, priority, title, text, why) {
  return { domain, priority, title, text, why };
}

/**
 * What the questionnaire answers add, for one domain.
 *
 * Folic acid before conception, a twin pregnancy, two weeks of low mood
 * after a birth, a child whose growth worries her — each was asked, each
 * was stored, and none reached the plan. intakeModel decides what each
 * answer calls for; this only files it under the right heading, with the
 * question it came from so the card can reopen the form on it.
 */
function historyItems(ctx, domain) {
  return intakeModel.concernsFor(ctx.history, { stage: ctx.stage, age: ctx.age, t: ctx.t })
    .filter((c) => c.domain === domain)
    .map((c) => ({ ...item(c.domain, c.priority, c.title, c.text, c.why), field: c.field }));
}

/** urgent first, then high, then the rest — stable within each band. */
const ORDER = { urgent: 0, high: 1, normal: 2 };
const byPriority = (a, b) => ORDER[a.priority] - ORDER[b.priority];

/** Which risk factors actually contributed, biggest first. */
function driversOf(risk) {
  if (!risk) return [];
  return risk.factors
    .filter((f) => f.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((f) => ({
      id: f.id, band: f.band, name: f.name, points: f.points, detail: f.detail,
    }));
}

/**
 * True when a factor is carrying weight in the score, in one of these bands.
 *
 * Matched on `id` — a stable 'bp' or 'sugar' — and not on the display name,
 * which is translated: `d.name === 'Blood pressure'` was true in English and
 * false in Bangla. The band matters as much: a low blood pressure adds to the
 * score too, and must never bring up "cut the salt".
 */
const HIGH_BP = ['raised', 'high', 'crisis'];
const HIGH_SUGAR = ['raised', 'high', 'very_high', 'crisis'];
const driving = (drivers, id, bands) => drivers.some((d) => d.id === id && (!bands || !d.band || bands.includes(d.band)));

/**
 * Her conditions, read from the free-text column by the shared library: "no
 * diabetes" is not diabetes, and what belonged to a past pregnancy is marked
 * `past`. The blood group counts too — an A− on her record is Rh negative
 * whether or not she typed the words.
 */
function conditionsOf(user, stage = user.stage || 'pregnant', lang = 'en') {
  const text = String(user.conditions || '');
  const found = clinical.conditionsIn(text, { pregnant: stage === 'pregnant', stage });
  const known = found.filter((c) => !c.past).map((c) => ({
    key: c.id,
    label: lang === 'bn' ? c.bn : c.en,
    care: strings.care(c, lang),
    move: c.move || null,
    moveText: strings.moveText(c, lang),
    private: Boolean(c.private),
  }));
  if (clinical.rhNegative(user.blood_group || user.bloodGroup) || /\brh(esus)?[ -]*(neg|-|−)/i.test(text)) {
    known.push({ key: 'rh', label: lang === 'bn' ? 'আরএইচ নেগেটিভ' : 'Rh negative', care: null, move: null, moveText: null, private: false });
  }
  return {
    raw: text.split(',').map((c) => c.trim()).filter(Boolean),
    known,
    has: (...keys) => known.some((k) => keys.includes(k.key)),
  };
}

/* ---------------------------------------------------------------- food */

/** Foods this plan suggests, by what they contain. */
const CONTAINS = {
  nut: ['nuts', 'peanut butter'],
  egg: ['egg', 'khichuri with an egg', 'egg yolk', 'a boiled egg', 'an egg with the roti'],
  milk: ['milk', 'yoghurt', 'full-fat yoghurt', 'a glass of milk', 'yoghurt with the fruit'],
  fish: ['fish', 'small fish with bones'],
  wheat: ['whole wheat roti', 'an egg with the roti'],
  lentil: ['lentils', 'beans', 'dal', 'chickpeas'],
  meat: ['meat', 'chicken', 'liver'],
  fruit: ['banana', 'fruit', 'orange', 'yoghurt with the fruit', 'dates'],
};
/** How she may have written it. */
const ALLERGIC_TO = {
  nut: /nut|almond|cashew|বাদাম|badam/i,
  egg: /egg|ডিম|\bdim\b/i,
  milk: /milk|dairy|lactose|casein|yog|cheese|দুধ|dudh/i,
  fish: /fish|prawn|shrimp|shellfish|crab|মাছ|চিংড়ি|mach\b|chingri/i,
  wheat: /wheat|gluten|coeliac|celiac|flour|গম|আটা|ময়দা/i,
  lentil: /lentil|bean|dal\b|pea\b|chickpea|legume|ডাল/i,
  meat: /beef|meat|chicken|mutton|মাংস|গরু|mangsho/i,
  fruit: /banana|orange|citrus|fruit|কলা|ফল/i,
};
const allergensOf = (text) => Object.keys(ALLERGIC_TO).filter((k) => ALLERGIC_TO[k].test(String(text || '')
  .replace(/\b(no|none|not) (known |food )*(allerg\w*|allergic)?[^,.;]*/gi, ' ').replace(/coconut|doughnut|nutmeg/gi, ' ')));

/** The foods on a list that she can eat, in plain words. */
function foods(ctx, list) {
  const bad = new Set(ctx.allergens.flatMap((k) => CONTAINS[k]));
  const fine = list.filter((f) => !bad.has(f)).slice(0, 4).map(ctx.t.plain);
  if (fine.length < 2) return fine[0] || null;
  return ctx.t`${fine.slice(0, -1).join(', ')} or ${fine[fine.length - 1]}`;
}
const Cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** The two biggest reasons for the score, as they read inside a sentence. */
const mainReasons = ({ drivers, t }) => drivers.slice(0, 2).map((d) => d.name.toLowerCase()).join(t.plain(' and ')) || 'your recent readings';

/* ------------------------------------------------------------ nutrition */

function nutrition(ctx) {
  const {
    stage, trimester, week, drivers, conditions, weightGain, vitals, history, t,
  } = ctx;
  const out = [];
  const kidney = conditions.has('kidney', 'transplant');

  if (ctx.allergens.length) {
    const said = String(history.allergies).trim();
    out.push(item('nutrition', 'high',
      'Foods you are allergic to are left out of this plan',
      t`You told us: ${said}. We have taken matching foods out of the suggestions here, but read labels and ask what is in anything you did not cook. Swelling of the face or trouble breathing after eating means hospital now.`,
      'From the allergies on your record.'));
  }

  /* --- what the numbers on her own record change ---------------------- */

  const lowSugar = driving(drivers, 'sugar', ['low', 'very_low']);
  if (lowSugar) {
    out.push(item('nutrition', 'high',
      'Do not skip a meal',
      'Eat every three to four hours, with something before bed, and keep sugar or a sweet drink within reach. If you take insulin or diabetes tablets, ask your doctor today whether the dose is too much.',
      vitals?.sugar ? t`Your last glucose was ${vitals.sugar} mg/dL, which is low.` : 'Your last glucose was below normal.'));
  }

  const highGlucose = !lowSugar && (driving(drivers, 'sugar', HIGH_SUGAR) || conditions.has('gdm'));
  if (highGlucose) {
    const reading = driving(drivers, 'sugar', HIGH_SUGAR) ? vitals?.sugar : null;
    const slow = foods(ctx, ['brown rice', 'whole wheat roti', 'oats', 'lentils']);
    out.push(item('nutrition', 'high',
      'Spread the carbohydrate across the day',
      t`Three modest meals and two or three snacks, rather than two large meals. Choose slower carbohydrates such as ${slow}, and keep fruit juice and sweet drinks out of the day entirely.`,
      reading
        ? t`Your last fasting glucose was ${reading} mg/dL. Spreading the load is what flattens the peak after eating.`
        : 'Diabetes is on your record, and how the carbohydrate is spread matters more than how much of it there is.'));
    const pair = foods(ctx, ['an egg with the roti', 'yoghurt with the fruit', 'fish', 'chicken', 'lentils', 'nuts']);
    if (pair) {
      out.push(item('nutrition', 'normal',
        'Put protein or fat alongside the starch',
        t`${Cap(pair)}. It slows the same food down.`,
        'Same reason as above — this is the practical version of it.'));
    }
  }

  const highBp = driving(drivers, 'bp', HIGH_BP) || conditions.has('htn', 'preeclampsia');
  if (highBp) {
    const bp = driving(drivers, 'bp', HIGH_BP) && vitals?.systolic ? `${vitals.systolic}/${vitals.diastolic} mmHg` : null;
    out.push(item('nutrition', 'high',
      'Bring the salt down',
      'Under about 2 g of sodium a day — roughly one level teaspoon of salt across everything. The salt that matters is mostly not the salt shaker: it is pickles, packet snacks, stock cubes, processed meat and restaurant food. Food alone does not treat high blood pressure, so keep to your tablets.',
      bp
        ? t`Your last reading was ${bp}, which is above the range this is aimed at.`
        : 'High blood pressure is on your record.'));
    // potassium builds up when the kidneys are weak, and too much stops the heart
    const potassium = foods(ctx, ['banana', 'sweet potato', 'spinach', 'beans', 'yoghurt']);
    if (!kidney && potassium) {
      out.push(item('nutrition', 'normal',
        'More potassium, from food',
        t`${Cap(potassium)}. Potassium works against sodium rather than alongside it.`,
        'Paired with the sodium reduction above — the ratio matters as much as either number.'));
    }
  }

  if (kidney) {
    out.push(item('nutrition', 'high',
      'Ask for a kidney diet before changing yours',
      'With weak kidneys, foods that are healthy for others can be harmful: bananas, spinach, beans, salt substitutes and extra protein all need a limit set by your doctor. Ask how much you should drink as well.',
      'Kidney disease is on your record, so the general advice does not fit you.'));
  }

  if (conditions.has('thalassaemia')) {
    out.push(item('nutrition', 'high',
      'Do not take iron unless a blood test says you need it',
      'With thalassaemia the body can already hold too much iron. Ask for a ferritin test first. Folic acid is usually advised, at a higher dose.',
      'Thalassaemia is on your record.'));
  } else if (conditions.has('anaemia', 'severe_anaemia')) {
    out.push(item('nutrition', 'high',
      'Take iron where it will actually absorb',
      'With something sour — lemon, amla or tomato. Not with tea, coffee, milk or calcium tablets, which cut absorption sharply. If it is prescribed as a tablet, an empty stomach absorbs best, but with food is better than not taking it.',
      'Anaemia is on your record, and iron taken with tea is close to iron not taken.'));
  }

  // the ordinary tablet is too little for these, and it is an easy thing to miss
  if (stage === 'planning' || (stage === 'pregnant' && week !== null && week !== undefined && week < 13)) {
    const why = conditions.known.find((c) => ['gdm', 'epilepsy', 'thalassaemia'].includes(c.key));
    if (why) {
      out.push(item('nutrition', 'high',
        'Ask about a higher dose of folic acid',
        'With your history doctors usually prescribe 5 mg a day until week 12, more than ten times the ordinary tablet. It needs a prescription.',
        t`${why.label} is on your record.`));
    }
  }

  if (weightGain && weightGain.status === 'below') {
    const dense = foods(ctx, ['nuts', 'peanut butter', 'full-fat yoghurt', 'khichuri with an egg', 'a glass of milk', 'fish', 'avocado', 'chickpeas']);
    out.push(item('nutrition', 'high',
      'Add energy in small, dense amounts',
      t`${Cap(dense || 'an extra small meal')}. Easier to manage as extra snacks than as bigger meals, particularly if you are nauseous.`,
      t`You have gained ${weightGain.gainedKg} kg by week ${weightGain.week}; the usual range for your starting BMI is ${weightGain.expected.low}–${weightGain.expected.high} kg by now.`));
  }

  if (weightGain && weightGain.status === 'above') {
    out.push(item('nutrition', 'normal',
      'Look at drinks and portions before food groups',
      'Sweet drinks, juice and sugary tea are the usual place this shows up. Nothing needs cutting out — pregnancy is not the time to restrict — but the easy calories are worth finding.',
      t`You have gained ${weightGain.gainedKg} kg by week ${weightGain.week}, against a usual range of ${weightGain.expected.low}–${weightGain.expected.high} kg.`));
  }

  /* --- what the stage changes ---------------------------------------- */

  if (stage === 'pregnant' && trimester) {
    const energy = ENERGY_BY_TRIMESTER[trimester];
    out.push(item('nutrition', 'normal',
      t`Energy in trimester ${trimester}: ${energy.amount}`,
      energy.why,
      t`You are in trimester ${trimester}, and the extra energy a pregnancy needs changes with it.`));
  }

  if (stage === 'pregnant' && trimester === 1) {
    out.push(item('nutrition', 'normal',
      'If you are being sick, aim for frequency over balance',
      'Dry, plain, small and often beats a balanced plate you cannot keep down. A balanced week matters; a balanced meal does not. If you cannot keep fluids down for a day, be seen.',
      'Trimester 1 — nausea is at its worst now and eases for most people by around week 14.'));
  }

  if (stage === 'new-mother') {
    const hand = foods(ctx, ['nuts', 'dates', 'a boiled egg', 'fruit', 'chickpeas', 'puffed rice']);
    out.push(item('nutrition', 'normal',
      'Eat when the baby feeds',
      t`Keep something one-handed within reach of where you feed: ${hand}. The gap between meals is what actually breaks in these months, not the food itself.`,
      'You are in the months after the birth, when the obstacle is time rather than knowledge.'));
  }

  if (stage === 'loss') {
    const iron = foods(ctx, ['lentils', 'dark leafy greens', 'egg', 'fish', 'meat']);
    out.push(item('nutrition', 'high',
      'Eat to replace the blood you lost',
      t`${Cap(iron)}, with something sour to help the iron in. Small meals are fine if you have no appetite. Ask for a haemoglobin test if you are dizzy or worn out.`,
      'You are recovering after a loss, and bleeding is the most common reason for feeling weak.'));
  }

  if (stage === 'parent') {
    const iron = foods(ctx, ['egg yolk', 'liver', 'lentils', 'dark leafy greens', 'meat', 'small fish with bones']);
    out.push(item('nutrition', 'normal',
      'Iron-rich food at every main meal',
      t`${Cap(iron)}. Pair it with something sour rather than with milk. No honey before one year, and no whole nuts before five.`,
      'Iron deficiency is the commonest nutritional problem in young children in Bangladesh, and it is easiest to prevent at the table.'));
  }

  if (stage === 'planning') {
    out.push(item('nutrition', 'high',
      'Start folic acid now, not when you conceive',
      '400 µg daily, from at least a month before. The part of the baby it protects is formed in the weeks before most people know they are pregnant.',
      'You have told us you are planning a pregnancy — this is the one recommendation whose window is already open.'));
  }

  /* --- always true, and worth saying once ----------------------------- */

  if (stage === 'pregnant' || stage === 'planning') {
    out.push(item('nutrition', 'normal',
      'Caffeine under 200 mg',
      'About two cups of instant coffee, or three or four cups of tea. Worth counting because it adds up quietly.',
      'A general pregnancy limit rather than something in your readings.'));
  }

  return [...out, ...historyItems(ctx, 'nutrition')].sort(byPriority);
}

/* -------------------------------------------------------------- targets */

/** The daily targets to show alongside the advice, for her stage. */
function targetsFor(ctx) {
  const { stage, trimester, conditions } = ctx;
  const base = (TARGETS[stage] || TARGETS.pregnant).map((t) => ({ ...t }));

  // these are not on the standard figure, and the wrong dose does harm
  const asPrescribed = (key, why) => {
    const t = base.find((x) => x.key === key);
    if (t) Object.assign(t, { amount: 'As prescribed', why, flagged: true });
  };
  if (stage !== 'parent') {
    if (conditions.has('thalassaemia')) asPrescribed('iron', 'With thalassaemia extra iron can build up and do harm. Take it only if a ferritin test shows you need it.');
    else if (conditions.has('anaemia', 'severe_anaemia')) asPrescribed('iron', 'Anaemia on your record means your dose is a clinical decision, not a general figure. Take what you were prescribed.');
    if (conditions.has('kidney', 'transplant')) {
      asPrescribed('protein', 'With kidney disease, both too much and too little protein do harm. Your doctor sets the amount.');
      asPrescribed('fluid', 'With kidney disease, ask your doctor how much to drink.');
    }
    if (conditions.has('heart', 'pulm_htn')) asPrescribed('fluid', 'With a heart condition, ask your doctor how much to drink.');
    if (conditions.has('gdm', 'epilepsy', 'thalassaemia')) asPrescribed('folate', 'With your history the usual dose is higher and needs a prescription. Ask your doctor.');
    if (conditions.has('thyroid')) asPrescribed('iodine', 'With a thyroid condition, ask your doctor before taking an iodine supplement.');
  }

  if (stage === 'pregnant' && trimester) {
    base.push({
      key: 'energy',
      label: 'Extra energy',
      amount: ENERGY_BY_TRIMESTER[trimester].amount,
      why: ENERGY_BY_TRIMESTER[trimester].why,
    });
  }

  return base;
}

/* ------------------------------------------------------------- exercise */

/**
 * Movement.
 *
 * The one place in this file where wrong advice can hurt someone directly, so
 * a high-risk profile gets no exercise programme at all — it gets told to ask
 * first, and offered only what is safe regardless.
 */
const MOVE = { none: 0, gentle: 1, light: 2, moderate: 3 };

function exercise(ctx) {
  const {
    stage, week, trimester, risk, drivers, log, conditions, t,
  } = ctx;
  const out = [];
  const level = risk ? risk.level : null;
  const pregnant = stage === 'pregnant';
  const who = pregnant ? 'obstetrician' : 'doctor';
  const urgent = risk?.urgency === 'emergency' || risk?.urgency === 'today';
  // the strictest limit any of her conditions sets
  const limit = conditions.known.filter((c) => c.move && MOVE[c.move] <= MOVE.light)
    .sort((a, b) => MOVE[a.move] - MOVE[b.move])[0];
  const carrying = pregnant || stage === 'new-mother' || stage === 'loss';

  if (urgent || limit?.move === 'none') {
    out.push(item('exercise', 'urgent',
      t`Rest until your ${who} has seen you`,
      'No walks for exercise, no classes, no lifting. This is not the day to push through.',
      urgent ? t`Something on your record needs attention first: ${findingsLine(risk, t)}.` : limit.moveText));
  } else if (level === 'high' && carrying) {
    out.push(item('exercise', 'urgent',
      t`Wait for your ${who} before changing anything`,
      'Do not start, continue or increase an exercise routine on the strength of this page. With this on your record, whether activity is safe for you is a decision only the doctor seeing you can make.',
      t`Your current assessment is ${risk.label.toLowerCase()} (${risk.score}/100), driven by ${mainReasons(ctx)}.`));
  } else if (limit) {
    out.push(item('exercise', 'high',
      limit.move === 'gentle' ? 'Gentle movement only' : 'Keep it light',
      t`${limit.moveText} Stop with any bleeding, pain, breathlessness or dizziness.`,
      t`${limit.label} is on your record.`));
  }
  if (out.length) {
    if (!conditions.has('waters_gone')) {
      out.push(item('exercise', 'normal',
        'Pelvic floor exercises are safe meanwhile',
        'Ten slow squeezes and ten quick ones, a few times a day. They need no exertion and can be done sitting or lying.',
        'Safe at any risk level, which is why it is the only thing offered here for now.'));
    }
    return out;
  }

  if (pregnant) {
    if (level === 'medium' || level === 'unknown') {
      out.push(item('exercise', 'high',
        'Keep moving, but do not start anything new and hard',
        'Continue what your body is already used to. This is not the moment to begin a programme you have not done before — mention any change to your doctor at the next visit.',
        level === 'unknown'
          ? 'There is no recent blood pressure on your record, and it is the reading that decides how much is safe.'
          : t`Your assessment is medium risk (${risk.score}/100). Movement still helps; a sudden increase is what is not advised.`));
    } else {
      out.push(item('exercise', 'normal',
        '150 minutes a week, moderate',
        'Thirty minutes on most days: brisk walking, swimming, stationary cycling or prenatal yoga. Moderate means you can still hold a conversation while doing it.',
        'The standard antenatal recommendation, and nothing on your record gives a reason to reduce it.'));
    }

    if (driving(drivers, 'sugar', HIGH_SUGAR)) {
      out.push(item('exercise', 'high',
        'Walk for ten minutes after meals',
        'A short walk after eating lowers the glucose peak more reliably than the same walk at another time of day.',
        'Blood glucose is one of the things raising your score, and this is the cheapest thing that moves it.'));
    }

    out.push(item('exercise', 'normal',
      'Pelvic floor, daily',
      'Ten slow squeezes and ten quick ones, two or three times a day. The habit is what matters, not the session.',
      'Recommended right through pregnancy and after the birth, whatever else is going on.'));

    if (trimester >= 2) {
      out.push(item('exercise', 'normal',
        'Nothing flat on your back',
        'From the second trimester the weight of the uterus presses on the vein returning blood to your heart. Side-lying or propped up instead — this rules out ordinary sit-ups and some yoga positions.',
        t`You are in trimester ${trimester}, which is when this starts to matter.`));
    }

    out.push(item('exercise', 'normal',
      'Avoid falls and overheating',
      'No contact sport, no cycling on the road, nothing at altitude, no hot yoga and no saunas. A fall and a raised core temperature are the two specific risks.',
      'General to pregnancy rather than to your readings.'));

    if (week >= 28) {
      out.push(item('exercise', 'normal',
        'Stop and rest if anything feels wrong',
        'Bleeding, leaking fluid, contractions, chest pain, calf pain or swelling, or dizziness mean stop and call. Do not push through any of those.',
        t`You are at week ${week}, when it is worth knowing the stop signs by heart.`));
    }
  }

  if (stage === 'new-mother') {
    out.push(item('exercise', 'high',
      'Pelvic floor first, everything else after the six-week check',
      'Pelvic floor work can start almost immediately and matters most. Running, jumping and abdominal work wait until you have been checked — earlier return is what causes lasting problems.',
      'You are in the months after the birth, where sequence matters more than effort.'));
    out.push(item('exercise', 'normal',
      'Walking, building slowly',
      'Start with what you can do without soreness the next day and add to it weekly. Pushing the pram counts.',
      'The safest way back, and the one least likely to be abandoned.'));
  }

  if (stage === 'loss') {
    out.push(item('exercise', 'normal',
      'Rest first, then short walks',
      'Rest while you are bleeding. When it has eased, a few minutes of walking a day is enough to start with. Bleeding that gets heavier means it is too soon.',
      'Your body is recovering, and there is no target to meet.'));
  }

  if (stage === 'planning') {
    out.push(item('exercise', 'normal',
      'Build the habit before you conceive',
      '150 minutes a week now is easier to maintain through a pregnancy than to start during one.',
      'You are planning a pregnancy — this is the easiest time to change it.'));
  }

  if (stage === 'general') {
    out.push(item('exercise', 'normal',
      'A brisk walk on most days',
      'Thirty minutes, five days a week, or ten minutes three times a day.',
      'The general advice for every adult.'));
  }

  if (stage === 'parent' && (ctx.childMonths === null || ctx.childMonths === undefined || ctx.childMonths < 9)) {
    out.push(item('exercise', 'normal',
      'Floor time for the baby, every day',
      'Supervised time on the tummy while awake builds the neck and shoulder strength that rolling and crawling need.',
      'Aimed at your child rather than at you, which is what this stage calls for.'));
  } else if (stage === 'parent') {
    out.push(item('exercise', 'normal',
      'Active play together, every day',
      'Running, climbing, dancing and ball games: about three hours spread over the day for a child under five, an hour from five.',
      'It counts for your child and for you.'));
  }

  // her own sleep is an exercise input, not only a lifestyle one
  if (log && log.avgSleepHours != null && log.avgSleepHours < 6) {
    out.push(item('exercise', 'normal',
      'Take the rest over the workout',
      'On the days you have slept badly, a walk is worth more than a session. Training on very little sleep is where injuries come from.',
      t`You have averaged ${log.avgSleepHours} hours of sleep across your last ${log.days} logged days.`));
  }

  return out.sort(byPriority);
}

/** "High blood pressure and bleeding", never naming what is private. */
function findingsLine(risk, t) {
  const open = (risk?.findings || []).filter((f) => !f.private && clinical.atLeast(f.level, 'today')).slice(0, 2);
  return open.length ? open.map((f) => f.title.toLowerCase()).join(t.plain(' and ')) : 'your last entry';
}

/* ------------------------------------------------------------ lifestyle */

function lifestyle(ctx) {
  const {
    stage, week, trimester, risk, drivers, log, symptoms, conditions, t,
  } = ctx;
  const out = [];
  const level = risk ? risk.level : null;
  const pregnant = stage === 'pregnant';
  const recovering = stage === 'new-mother' || stage === 'loss';

  /* --- what cannot wait, in her own language, before anything else ---- */

  const findings = risk?.findings || [];
  for (const f of findings.filter((x) => clinical.atLeast(x.level, 'today'))) {
    out.push(item('lifestyle', 'urgent', f.title, f.text,
      f.kind === 'vital' ? 'From your own readings.' : 'From what you logged.'));
  }
  for (const f of findings.filter((x) => x.level === 'check' || x.level === 'soon')) {
    out.push(item('lifestyle', 'high', f.title, f.text,
      f.kind === 'vital' ? 'From your own readings.' : 'From what you logged.'));
  }
  const urgent = findings.some((f) => clinical.atLeast(f.level, 'today'));

  /* --- monitoring, which is what the risk level really changes -------- */

  if (level === 'high') {
    if (!urgent) {
      out.push(item('lifestyle', 'urgent',
        pregnant ? 'Have an obstetrician follow this pregnancy' : 'Speak to your doctor this week',
        pregnant
          ? 'What is on your record needs a specialist’s plan. If you are already seeing an obstetrician, tell them at your next visit what you have logged here; if not, book one this week.'
          : 'What is on your record needs someone who can examine you. This page is not a substitute for that.',
        t`${risk.label} (${risk.score}/100), driven by ${mainReasons(ctx)}.`));
    }
    out.push(item('lifestyle', 'high',
      'Know the signs that mean go in now',
      pregnant
        ? 'Severe headache, blurred or flashing vision, pain under the ribs on the right, sudden swelling of the face or hands, a fit, heavy bleeding, or the baby moving less than usual. Any one of them, go — do not wait to see if it settles.'
        : recovering
          ? 'Soaking a pad in an hour, severe headache, blurred vision, a fit, fever, chest pain, trouble breathing, or one painful swollen leg. Any one of them, go — do not wait to see if it settles.'
          : 'Severe headache, chest pain, trouble breathing, weakness on one side, or fainting. Any one of them, go — do not wait to see if it settles.',
      'These are the warning signs that matter most at this level.'));
    if (driving(drivers, 'bp', HIGH_BP) || conditions.has('htn', 'preeclampsia', 'eclampsia')) {
      out.push(item('lifestyle', 'high',
        'Blood pressure twice a day, written down',
        'Morning and evening, sitting, same arm. The trend is what your doctor will want, not a single number.',
        'At this level, a single reading tells nobody very much.'));
    }
  } else if (level === 'medium') {
    if (!urgent) {
      out.push(item('lifestyle', 'high',
        'A check-up within the week',
        'Bring your logged readings with you — the trend is the useful part, and this app can produce a report you can hand over.',
        t`${risk.label} (${risk.score}/100). Nothing here is an emergency; it is worth a professional look sooner than your next routine visit.`));
    }
    out.push(item('lifestyle', 'normal',
      'Log your readings every day',
      'Blood pressure first, then glucose and weight if you can measure them, at the same time each day.',
      'Daily numbers make a trend; occasional ones make noise.'));
  } else if (level === 'unknown') {
    out.push(item('lifestyle', 'high',
      'Have your blood pressure measured this week',
      'At a clinic, a community health worker or a pharmacy, then add it here. High blood pressure usually has no symptoms, so a measurement is the only way to know.',
      'There is no blood pressure on your record from the last two months, so we cannot say how you are doing.'));
  } else if (level === 'low' && !urgent) {
    out.push(item('lifestyle', 'normal',
      pregnant || recovering ? 'Keep logging twice a week' : 'Keep a reading now and then',
      'There is nothing to chase here. The value of the record is that it exists before anything changes.',
      t`${risk.label} (${risk.score}/100) — your readings are within range.`));
  }

  /* --- what each condition on her record calls for -------------------- */

  for (const c of conditions.known.filter((x) => x.care)) {
    out.push(item('lifestyle', 'high', c.care[0], c.care[1], t`${c.label} is on your record.`));
  }

  /* --- what she has actually been logging ----------------------------- */

  if (log && log.days > 0) {
    const target = FLUID_TARGET[stage] ?? 2.5;
    // "drink more" is wrong for a failing heart or kidney
    const measured = conditions.has('kidney', 'transplant', 'heart', 'pulm_htn');
    if (!measured && log.avgWaterLitres != null && log.avgWaterLitres < target) {
      out.push(item('lifestyle', 'normal',
        'Drink more water',
        pregnant
          ? t`You are averaging ${log.avgWaterLitres} L a day; the target for where you are is about ${target} L. Dehydration shows up first as headaches and constipation, and later on as tightenings that are not labour.`
          : t`You are averaging ${log.avgWaterLitres} L a day; the target for where you are is about ${target} L. Dehydration shows up first as headaches and constipation.`,
        t`Measured from the ${log.days} days you logged, not assumed.`));
    }

    if (log.avgSleepHours != null && log.avgSleepHours < 7) {
      out.push(item('lifestyle', log.avgSleepHours < 6 ? 'high' : 'normal',
        'Protect the sleep you can get',
        pregnant
          ? 'A pillow between the knees and one under the bump helps more than anything else at this stage. If you are waking to pass urine, move your fluid earlier in the day rather than drinking less overall.'
          : stage === 'new-mother'
            ? 'Sleep when the baby sleeps, and let someone else take one waking. If you cannot sleep even when you have the chance, tell your doctor.'
            : 'The same bedtime every night, a dark room and no phone for the last half hour do more than sleeping in.',
        t`You have averaged ${log.avgSleepHours} hours across your last ${log.days} logged days.`));
    }

    if (['Sad', 'Anxiety', 'Stress', 'Angry', 'Tired'].includes(log.commonMood)) {
      out.push(item('lifestyle', log.commonMood === 'Sad' ? 'high' : 'normal',
        'This is worth telling someone about',
        pregnant || recovering
          ? 'Low mood and anxiety in pregnancy and afterwards are common, treatable, and consistently under-reported. Telling your midwife or doctor is not an overreaction. To talk to someone now, call Kaan Pete Roi on 09612-119911.'
          : 'Low mood and worry are common and treatable. If it lasts more than two weeks, tell a doctor. To talk to someone now, call Kaan Pete Roi on 09612-119911.',
        t`"${log.commonMood}" has been your most frequent mood across your last ${log.days} logged days.`));
    }
  }

  // "next visit" is the wrong advice for what cannot wait, and a private entry is not repeated here
  const hidden = new Set(findings.filter((f) => f.private).map((f) => f.value));
  const open = (symptoms || []).filter((s) => !hidden.has(s.name));
  if (open.length && !urgent) {
    const names = open.slice(0, 3).map((s) => strings.sign(s.name, ctx.lang).toLowerCase()).join(', ');
    out.push(item('lifestyle', 'normal',
      'Bring your symptom log to the next visit',
      'How many days something has lasted is the part that gets forgotten in the room, and it is usually the part that decides what happens next.',
      open.length > 3 ? t`You are currently logging ${names} and ${open.length - 3} more.` : t`You are currently logging ${names}.`));
  }

  /* --- what the stage changes ---------------------------------------- */

  if (stage === 'pregnant' && week >= 28) {
    out.push(item('lifestyle', 'high',
      'Count movements daily',
      'Get to know what a normal day of movement feels like for your baby, at the time of day they are usually busiest. Call the same day if that pattern changes — not tomorrow, and do not wait for a fixed number of kicks.',
      t`You are at week ${week}, from which reduced movement is the single most important thing you can notice yourself.`));
  }

  if (stage === 'pregnant' && week >= 34) {
    out.push(item('lifestyle', 'normal',
      'Have the bag packed and the route decided',
      'Notes, cards, phone charger. Decide now who takes you and how, and make sure someone else knows the plan.',
      t`Week ${week} — most people pack around now, earlier after a previous early birth.`));
  }

  if (stage === 'pregnant' && trimester === 1) {
    out.push(item('lifestyle', 'normal',
      'Nothing to smoke, nothing to drink, nothing unprescribed',
      'No safe amount of alcohol has been established in pregnancy. Check any medicine or supplement — including herbal ones — with a pharmacist before taking it.',
      'Trimester 1, when organs are forming and exposure matters most.'));
  }

  if (conditions.has('rh') && (pregnant || recovering)) {
    out.push(item('lifestyle', 'high',
      'Ask about your anti-D injection',
      pregnant
        ? 'If you are Rh negative and the baby is Rh positive, anti-D at 28 weeks, after the birth, and within 72 hours of any bleed or fall prevents problems in this pregnancy and the next. Check the timing has been booked.'
        : stage === 'loss'
          ? 'After a loss, anti-D may be needed within 72 hours to protect a later pregnancy. If you have not had it, ask today.'
          : 'If your baby is Rh positive, anti-D is given within 72 hours of the birth to protect your next pregnancy. If you are not sure you had it, ask today.',
      'An Rh-negative blood group is on your record.'));
  }

  if (stage === 'loss') {
    out.push(item('lifestyle', 'high',
      'Go to hospital with any of these',
      'Soaking a pad in an hour, fever, bad-smelling discharge, severe belly pain, or fainting. They can mean something is left behind or infected, and both are treatable.',
      'You are recovering after a loss.'));
    out.push(item('lifestyle', 'high',
      'This was not your fault',
      'Most losses happen for reasons nobody could have changed. Grief has no timetable. Talk to someone you trust, or call Kaan Pete Roi on 09612-119911. If the days stay dark after two weeks, tell a doctor.',
      'You are recovering after a loss.'));
    out.push(item('lifestyle', 'normal',
      'Ask for a follow-up visit',
      'About two weeks on: to check the bleeding has stopped, test your blood, and talk about contraception or about trying again whenever you want to, if you want to.',
      'You are recovering after a loss.'));
  }

  if (stage === 'new-mother') {
    out.push(item('lifestyle', 'high',
      'Watch for more than the baby blues',
      'Low mood in the first two weeks is very common. Beyond that, or if it is severe, or if you cannot sleep even when the baby does, that is postnatal depression and it is treatable. Tell someone.',
      'You are in the window where this is both most likely and most often missed.'));
  }

  return [...out, ...historyItems(ctx, 'lifestyle')].sort(byPriority);
}

/* ----------------------------------------------------------------- API */

module.exports = {
  TARGETS,
  FLUID_TARGET,

  /**
   * Build the plan from a context that has already been gathered. Kept
   * separate from `forUser` so it can be exercised directly, without a
   * database, against a made-up profile.
   */
  build(ctx) {
    const lang = ctx.lang === 'bn' ? 'bn' : 'en';
    const t = strings.tag(lang);
    const conditions = ctx.conditions && ctx.conditions.has
      ? ctx.conditions
      : conditionsOf({ conditions: ctx.conditionsText || '', bloodGroup: ctx.bloodGroup, stage: ctx.stage }, ctx.stage || 'pregnant', lang);
    const drivers = driversOf(ctx.risk);
    const history = ctx.history || {};
    const full = {
      ...ctx, lang, t, conditions, drivers, history, allergens: allergensOf(history.allergies),
    };

    const log = ctx.log;
    const fluidTarget = FLUID_TARGET[ctx.stage] ?? 2.5;

    /*
     * The basis line. This is the feature, really: the difference between a
     * leaflet and a plan is being able to say what it was built from, and
     * being able to show it is what makes it checkable.
     */
    const basis = [];
    if (ctx.stage === 'pregnant' && ctx.week) basis.push(t`week ${ctx.week} of your pregnancy`);
    else if (ctx.stage) basis.push(STAGE_WORDS[ctx.stage] ?? 'your own health');
    if (ctx.risk) basis.push(t`your ${ctx.risk.label.toLowerCase()} assessment`);
    for (const d of drivers.slice(0, 3)) basis.push(d.name.toLowerCase());
    if (conditions.known.length) basis.push(...conditions.known.map((c) => c.label.toLowerCase()));
    if (ctx.weightGain) basis.push('your weight gain so far');
    if (ctx.history && intakeModel.linesFor(ctx.history, ctx.stage).length) basis.push('your questionnaire answers');
    if (log && log.days > 0) basis.push(t`${log.days} days of your own log`);

    return {
      stage: ctx.stage,
      week: ctx.week ?? null,
      trimester: ctx.trimester ?? null,
      risk: ctx.risk
        ? {
          level: ctx.risk.level, label: ctx.risk.label, score: ctx.risk.score, urgency: ctx.risk.urgency ?? 'none', drivers,
        }
        : null,
      conditions: conditions.known.map(({ key, label }) => ({ key, label })),
      targets: targetsFor(full).map(t.words),
      nutrition: nutrition(full).map(t.words),
      exercise: exercise(full).map(t.words),
      lifestyle: lifestyle(full).map(t.words),
      /*
       * The one intake figure this app can honestly show, because it is the
       * only one she actually logs. Everything else here is a target, and is
       * labelled as one.
       */
      hydration: log && log.avgWaterLitres != null
        ? {
          targetLitres: fluidTarget,
          avgLitres: log.avgWaterLitres,
          days: log.days,
          pct: Math.min(100, Math.round((log.avgWaterLitres / fluidTarget) * 100)),
        }
        : { targetLitres: fluidTarget, avgLitres: null, days: log?.days ?? 0, pct: null },
      basis: withoutRepeats(basis.map(t.plain)),
      /*
       * Said plainly rather than buried. The proposal calls this feature
       * AI-generated; what it actually is, is a rule engine reading her own
       * record, and a mother is better served by knowing which.
       */
      method: t.plain('Built by matching your record against published maternal guidance. No part of this is a diagnosis, and none of it overrides the person treating you.'),
    };
  },

  /**
   * Everything one mother's plan is built from, gathered in parallel.
   *
   * Exposed separately from `forUser` so the "what if my numbers were these"
   * form can swap the readings and rebuild without re-fetching, and without
   * losing the parts of her record the hypothetical does not change.
   */
  async context(userId, lang) {
    const user = await userModel.find(userId);
    if (!user) return null;
    const language = (lang || user.language) === 'bn' ? 'bn' : 'en';

    // a new mother's plan was being built for the week her old LMP reached
    const pregnancy = await pregnancyModel.ongoing(user);
    const [risk, weightGain, log, symptoms, vitals, child] = await Promise.all([
      riskModel.fromLatestVitals(user, pregnancy, language).catch(() => null),
      pregnancy ? pregnancyModel.weightGain(userId).catch(() => null) : null,
      dailyLogModel.summary(userId, 7).catch(() => null),
      symptomModel.all(userId).catch(() => []),
      vitalModel.current(userId).catch(() => null),
      childModel.forUser(userId).catch(() => null),
    ]);

    return {
      lang: language,
      // past the first birthday the plan is a parent's, whether or not she has told us
      stage: user.stage === 'new-mother' && child?.ageMonths >= 12 ? 'parent' : user.stage || 'pregnant',
      week: pregnancy ? pregnancy.week : null,
      trimester: pregnancy ? pregnancy.trimester : null,
      conditions: conditionsOf(user, user.stage || 'pregnant', language),
      risk,
      weightGain,
      log,
      symptoms,
      vitals,
      age: user.age ?? null,
      childMonths: child ? child.ageMonths : null,
      /* what she told the questionnaire — folic acid, low mood, a twin
         pregnancy, a child whose growth worries her */
      history: intakeModel.historyFor(user),
    };
  },

  /** `lang`: the language on the screen asking; her stored one otherwise. */
  async forUser(userId, lang) {
    const ctx = await this.context(userId, lang);
    return ctx ? this.build(ctx) : null;
  },
};
