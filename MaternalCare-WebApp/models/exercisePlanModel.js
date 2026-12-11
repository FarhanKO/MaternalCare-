/**
 * Exercise Plan Model — the rule engine that decides what exercise is suggested.
 *
 * This is the authority, the same way vaccinePlanModel is for vaccines. The AI
 * layer (exerciseAiModel) may pick from and explain what this allows; it can
 * never raise the intensity ceiling, lift a pause, or suggest an activity the
 * rules put on the "avoid" list.
 *
 * Every suggestion is worked out from:
 *
 *   stage             planning, pregnant, new mother, parent, general
 *   pregnancy week    trimester, lying on the back after ~16 weeks, birth prep
 *   weeks since birth and how the baby was born — the postnatal return ladder
 *   her vitals        blood pressure, temperature, heart rate, glucose (recent only)
 *   her symptoms      red flags pause everything; others steer the choice
 *   her check-ins     sleep and mood over the last week
 *   her history       multiples, preterm birth, pre-eclampsia, gestational diabetes
 *   her conditions    placenta praevia, cerclage, heart or lung disease, anaemia…
 *   body size         BMI (pre-pregnancy weight while pregnant)
 *   her answers       how active she was, a doctor's limit, pelvic pain, best time
 *   her children      a pram walk needs a baby; active play needs a child
 *
 * Two things come out of the rules for every person:
 *
 *   ceiling   the hardest intensity allowed (none < gentle < light < moderate < vigorous),
 *             the minimum over every limit that applies, each with its reason
 *   scores    how well each allowed activity fits her, with the reasons that
 *             earned the points — those reasons are what she reads
 *
 * `evaluate()` is pure — context and a date in, plan out — so every rule is
 * tested without a database (db/test-exercise-plan.js).
 *
 * Sources: ACOG Committee Opinion 804 (2020); WHO guidelines on physical
 * activity (2020); RCOG/NHS return-to-exercise after birth.
 */
const { EXERCISES, QUESTIONS } = require('./data/exerciseCatalog');
const { historyFor } = require('./intakeModel');

const DAY_MS = 86400000;
const LEVELS = ['none', 'gentle', 'light', 'moderate', 'vigorous'];
const rank = (l) => LEVELS.indexOf(l);
const LEVEL_WORD = {
  none: 'Rest for now', gentle: 'Gentle only', light: 'Light', moderate: 'Up to moderate', vigorous: 'Any intensity',
};

/** These keep their own time whatever time of day she prefers. */
const FIXED_TIME = new Set(['relaxation', 'post-meal-walk', 'calf-stretch', 'birth-ball']);
const PREFERRED_TIME = { morning: '06:30', afternoon: '16:30', evening: '18:30' };

/** Symptoms that mean: stop, and speak to a clinician. */
const RED_FLAGS = new Set([
  'Bleeding', 'Contractions', 'Shortness of breath', 'Blurred vision', 'Severe headache',
  'Reduced movement', 'Abdominal pain', 'Fever',
]);

/* ------------------------------------------------------------- dates */

const toDate = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + Math.round(n)); return iso(d); };
const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY_MS);
/** A reading is only used while it still describes her. */
const fresh = (on, today, days) => Boolean(on) && daysBetween(String(on).slice(0, 10), today) <= days;

/* ------------------------------------------------------- conditions */

/**
 * Free-text conditions on her profile, read with care: each pattern is a
 * condition ACOG lists as a reason to limit or avoid exercise in pregnancy,
 * or one that changes how to exercise safely.
 */
const CONDITIONS = [
  { re: /bed\s*-?rest/i, label: 'bed rest', cap: 'none', pregnantOnly: false, text: 'You are on bed rest — only breathing and relaxation until your doctor says otherwise.' },
  { re: /ruptured membranes|waters? (have )?broke|\bp?prom\b/i, label: 'ruptured membranes', cap: 'none', pregnantOnly: true, text: 'With your waters broken, do not exercise — contact your maternity unit.' },
  { re: /placenta\s*pr(a|ae|e)?vi|low[- ]?lying placenta/i, label: 'placenta praevia', cap: 'gentle', pregnantOnly: true, text: 'A low-lying placenta means exercise beyond gentle movement needs your obstetrician’s go-ahead.' },
  { re: /cerclage|cervical (insufficiency|incompetence)|short cervix/i, label: 'cervical insufficiency', cap: 'gentle', pregnantOnly: true, text: 'With a weak or stitched cervix, keep to gentle movement unless your obstetrician says more is fine.' },
  { re: /pre-?\s?eclampsia|toxaemia|toxemia/i, label: 'pre-eclampsia', cap: 'gentle', pregnantOnly: true, text: 'Pre-eclampsia on your record — keep to gentle movement and follow your clinician’s plan.' },
  { re: /heart (disease|failure|condition|problem)|cardiomyopathy|valve disease|congenital heart/i, label: 'heart condition', cap: 'gentle', pregnantOnly: false, text: 'With a heart condition, your cardiologist or obstetrician should set your exercise level.' },
  { re: /restrictive lung|pulmonary fibrosis|copd|lung disease/i, label: 'lung disease', cap: 'gentle', pregnantOnly: false, text: 'With a lung condition, get your doctor’s advice before anything more than gentle exercise.' },
  { re: /an(a)?emi/i, label: 'anaemia', cap: 'light', pregnantOnly: false, text: 'Anaemia makes you tire and get breathless sooner — keep it light until your iron is back up.' },
  { re: /hypertension|high blood pressure|\bhtn\b/i, label: 'high blood pressure', cap: 'moderate', pregnantOnly: false, text: 'With high blood pressure, avoid straining and holding your breath, and check your BP regularly.' },
];

/* ------------------------------------------------------------ engine */

function evaluate(ctx) {
  const today = ctx.today;
  const stage = ctx.stage || 'general';
  const a = ctx.intake && typeof ctx.intake === 'object' ? ctx.intake : {};
  const h = historyFor({ intake: a });
  const v = ctx.vitals || {};
  const symptoms = (ctx.symptoms || []).map((s) => ({ ...s, name: String(s.name) }));
  const has = (name) => symptoms.some((s) => s.name === name);
  const conditions = String(ctx.conditions || '');

  const limits = [];
  const alerts = [];
  const factors = [];
  const boosts = new Map();
  const excluded = new Map();
  const notes = new Map();
  const missing = [];
  let minutesScale = 1;
  let preferMorningAvoid = false;

  const cap = (level, why) => limits.push({ level, why });
  const alert = (level, title, text) => {
    if (!alerts.some((x) => x.title === title)) alerts.push({ level, title, text });
  };
  const factor = (text) => { if (!factors.includes(text)) factors.push(text); };
  const boost = (id, points, why) => {
    if (!EXERCISES[id]) return;
    const list = boosts.get(id) || [];
    list.push({ points, why });
    boosts.set(id, list);
  };
  const exclude = (id, why) => { if (EXERCISES[id] && !excluded.has(id)) excluded.set(id, why); };
  const excludeFlag = (flag, why) => {
    for (const [id, ex] of Object.entries(EXERCISES)) if (ex.flags.includes(flag)) exclude(id, why);
  };
  const note = (id, text) => {
    if (!EXERCISES[id]) return;
    const list = notes.get(id) || [];
    if (!list.includes(text)) list.push(text);
    notes.set(id, list);
  };
  const noteFlag = (flag, text) => {
    for (const [id, ex] of Object.entries(EXERCISES)) if (ex.flags.includes(flag)) note(id, text);
  };

  /* ------------------------------------------------- who she is */

  let week = null;
  if (ctx.lmp && (stage === 'pregnant' || stage === 'general')) {
    const w = Math.floor(daysBetween(ctx.lmp, today) / 7);
    if (w >= 0 && w <= 42) week = w;
  }
  const pregnant = stage === 'pregnant' || (stage === 'general' && week !== null);
  const trimester = week === null ? null : week < 13 ? 1 : week < 27 ? 2 : 3;

  const children = (ctx.children || [])
    .filter((c) => c && c.dob)
    .map((c) => ({ ...c, days: daysBetween(String(c.dob).slice(0, 10), today) }))
    .filter((c) => c.days >= 0)
    .sort((x, y) => x.days - y.days);
  const youngest = children[0] || null;
  const postpartumWeeks = stage === 'new-mother' && youngest ? Math.floor(youngest.days / 7) : null;
  const delivery = a.ex_delivery === 'csection' ? 'csection' : a.ex_delivery === 'vaginal' ? 'vaginal' : null;

  const age = Number.isFinite(ctx.age) ? ctx.age
    : ctx.dob ? Math.floor(daysBetween(String(ctx.dob).slice(0, 10), today) / 365.25) : null;

  // pre-pregnancy weight is the right one for BMI while pregnant
  const weight = pregnant ? (ctx.preWeightKg || null) : (v.weight_kg || ctx.weightKg || null);
  const height = ctx.heightCm || null;
  const bmi = weight && height ? Math.round((weight / ((height / 100) ** 2)) * 10) / 10 : null;
  const bmiBand = bmi === null ? null : bmi < 18.5 ? 'under' : bmi < 25 ? 'healthy' : bmi < 30 ? 'over' : bmi < 40 ? 'obese' : 'severe';

  const level = a.ex_level || null;
  const pelvic = a.ex_pelvic || null;

  /* ------------------------------------------------- stage */

  if (pregnant) {
    cap(level === 'regular' && (week === null || week < 28) ? 'vigorous' : 'moderate',
      level === 'regular' ? 'You were already exercising regularly before pregnancy.' : 'In pregnancy, moderate is the ceiling unless you were already training hard.');
    if (week === null) {
      missing.push('pregnancy');
      factor('Pregnant (week not set)');
      excludeFlag('supine', 'Lying flat on your back is avoided after the first trimester — add your dates so we can tell.');
    } else {
      factor(`Week ${week} of pregnancy`);
      if (week >= 16) {
        excludeFlag('supine', 'From about 16 weeks, lying flat on your back can press on a large vein and make you faint.');
      }
    }
    if (!(level === 'regular' && (week === null || week < 28))) {
      excludeFlag('impact', level === 'regular'
        ? 'Late in pregnancy, swap running for walking, swimming or cycling.'
        : 'Pregnancy is not the time to start running or jumping — walking, swimming and cycling give the same benefit.');
    } else {
      note('jogging', 'Only because you already ran before pregnancy. Keep to a pace you can talk at and stop with any pain or bleeding.');
    }
    if (week !== null && week >= 28) noteFlag('balance', 'Your balance shifts late in pregnancy — keep a wall or chair within reach.');

    boost('pelvic-floor', 3, 'Strong pelvic floor muscles in pregnancy mean less leaking now and after the birth.');
    if (trimester === 1) {
      boost('brisk-walk', 2, 'Walking is the easiest way to stay active through the first trimester.');
      boost('gentle-walk', 1, 'On tired or queasy days a short walk still counts.');
      boost('prenatal-yoga', 1, 'Prenatal yoga is safe from the start of pregnancy.');
      if (h.hadMiscarriage) {
        alert('info', 'Exercise does not cause miscarriage',
          'After a previous loss it is natural to worry, but moderate exercise is safe in early pregnancy and does not raise the risk.');
      }
    } else if (trimester === 2) {
      boost('brisk-walk', 3, 'The second trimester is usually when you have the most energy — a good time to build a walking habit.');
      boost('swimming', 2, 'Swimming supports your growing bump and is easy on the joints.');
      boost('prenatal-yoga', 2, 'Prenatal yoga helps posture as your bump grows.');
      boost('light-strength', 1, 'Light strength work now makes carrying a baby easier later.');
      boost('stationary-cycle', 1, 'Cycling indoors is a safe cardio option.');
    } else if (trimester === 3) {
      boost('swimming', 3, 'Late in pregnancy the water takes the weight off your back and legs.');
      boost('gentle-walk', 2, 'Shorter, easier walks suit the last trimester.');
      boost('side-leg-lift', 2, 'Done lying on your side — safe for strength late in pregnancy.');
      boost('breathing', 2, 'Slow breathing is the same skill you will use through contractions.');
      boost('pelvic-tilt', 1, 'Eases the back ache that is common in the last trimester.');
      boost('pelvic-floor', 1, 'Keep up pelvic floor squeezes right up to the birth.');
      if (week >= 32) boost('birth-ball', 3, 'From about 32 weeks a birth ball keeps your pelvis mobile.');
      if (week >= 34 && pelvic !== 'pain' && pelvic !== 'both') boost('supported-squat', 2, 'Supported squats strengthen your legs for labour positions.');
      if (week >= 37) {
        factor('Full term');
        boost('gentle-walk', 2, 'At full term, walking keeps you moving and comfortable.');
      }
      if (week >= 41) cap('light', 'Past your due date — keep to light walking and birth-ball work.');
    }
    if (h.multiples && h.multiples !== 'none') {
      factor(h.multiples === 'twins' ? 'Expecting twins' : 'Expecting triplets or more');
      cap(h.multiples === 'triplets' || (week !== null && week >= 20) ? 'light' : 'moderate',
        'A multiple pregnancy carries more load — keep effort lower, especially from mid-pregnancy.');
      excludeFlag('impact', 'No running or jumping with a multiple pregnancy.');
      alert('info', 'Ask about exercise at your next scan',
        `With ${h.multiples === 'twins' ? 'twins' : 'triplets or more'}, your obstetrician may want you to cut down from mid-pregnancy. These suggestions are already lighter.`);
    }
    if (h.hadPreterm) {
      factor('Previous preterm birth');
      if (week !== null && week >= 20) cap('light', 'After a previous preterm birth, keep effort light from mid-pregnancy unless your obstetrician says otherwise.');
    }
    if (h.hadPreeclampsia) {
      factor('Previous pre-eclampsia');
      alert('info', 'Keep logging your blood pressure',
        'With pre-eclampsia before, a weekly BP reading lets these suggestions change straight away if it rises.');
    }
    if (h.underCare === false) {
      alert('info', 'Get a check-up when you can',
        'These suggestions are safe for most pregnancies, but an antenatal check can spot anything that would change them.');
    }
    if (age !== null && age >= 35) factor(`Age ${age}`);
  } else if (stage === 'new-mother') {
    if (postpartumWeeks === null) {
      missing.push('baby');
      cap('light', 'Add your baby’s date of birth so the suggestions match how far into recovery you are.');
      factor('New mother (birth date not set)');
    } else {
      factor(`${postpartumWeeks} week${postpartumWeeks === 1 ? '' : 's'} since the birth`);
    }
    if (!delivery) missing.push('ex_delivery');
    // until she tells us, the slower caesarean timeline is the safe assumption
    const cs = delivery !== 'vaginal';
    if (cs) factor(delivery === 'csection' ? 'Caesarean birth' : 'Birth type not set — using the caesarean timeline to be safe');
    else factor('Vaginal birth');

    const w = postpartumWeeks;
    if (w !== null) {
      if (w < 2) cap('gentle', 'The first two weeks are for rest and recovery — gentle movement only.');
      else if (w < (cs ? 8 : 6)) cap('light', `Until ${cs ? '8' : '6'} weeks after a ${cs ? 'caesarean' : 'vaginal birth'}, keep it light while your body heals.`);
      else if (w < 12) cap('moderate', 'Build back gradually — high-impact exercise waits until about 12 weeks.');
      else cap('vigorous', 'Over 12 weeks since the birth.');

      if (w < 12) excludeFlag('impact', 'Running and jumping wait until about 12 weeks after the birth, and only once your pelvic floor feels strong.');
      if (w < 7) excludeFlag('water', 'Wait to swim until bleeding has stopped and you have had your 6-week check.');
      if (w < (cs ? 6 : 2)) exclude('core-restore', cs ? 'Tummy exercises start about 6 weeks after a caesarean, once the wound has healed.' : 'Start gentle tummy work after the first couple of weeks.');
      if (w < 6) exclude('postnatal-yoga', 'Postnatal yoga classes are usually from 6 weeks after the birth.');
    } else {
      excludeFlag('impact', 'Running and jumping wait until about 12 weeks after the birth.');
    }

    boost('pelvic-floor', 4, 'Pelvic floor exercises are the most important thing to do after any birth — start as soon as you feel able.');
    boost('breathing', 1, 'A few minutes of slow breathing helps with broken sleep and stress.');
    if (w === null || w >= 2) boost('pram-walk', 3, 'A daily walk with the baby is the best way back to fitness — and good for your mood.');
    if (w !== null && w < 2) boost('gentle-walk', 2, 'Short, gentle walks around the house or outside help circulation and healing.');
    boost('core-restore', 3, 'Rebuilds your deep tummy muscles safely before anything harder.');
    if (w !== null && w >= 6) {
      boost('postnatal-yoga', 2, 'From 6 weeks, postnatal yoga rebuilds posture and core.');
      boost('brisk-walk', 2, 'Picking up the pace of your walks is the next step back to fitness.');
    }
    if (w !== null && w >= (cs ? 10 : 8)) boost('light-strength', 1, 'Light weights help you carry and lift your baby without strain.');
    if (h.mood === 'often') {
      boost('pram-walk', 2, 'Being outside and moving helps with low mood after a birth.');
      boost('breathing', 2, 'Slow breathing helps when you feel anxious.');
      alert('info', 'You said you often feel down or anxious',
        'Exercise helps, but it is not a substitute for support. If it has lasted more than two weeks, tell your clinician — postnatal depression is common and treatable.');
    }
  } else if (stage === 'parent') {
    cap('vigorous', 'No limits from your stage.');
    factor('Parent');
    boost('brisk-walk', 2, 'Walking 30 minutes, five days a week, meets the weekly target on its own.');
    boost('light-strength', 2, 'Strength training twice a week protects your back from all the lifting and carrying.');
  } else if (stage === 'planning') {
    cap('vigorous', 'No limits from your stage.');
    factor('Planning a pregnancy');
    boost('brisk-walk', 2, 'Being active before pregnancy makes it easier to stay active during it.');
    boost('light-strength', 2, 'Getting stronger now helps with the extra load of pregnancy.');
    boost('pelvic-floor', 2, 'Starting pelvic floor exercises before pregnancy makes leaking less likely later.');
    if (bmiBand === 'over' || bmiBand === 'obese' || bmiBand === 'severe') {
      boost('brisk-walk', 1, 'Reaching a healthier weight before pregnancy lowers the risk of diabetes and high blood pressure in pregnancy.');
    }
  } else {
    cap('vigorous', 'No limits from your stage.');
    factor('General health');
    boost('brisk-walk', 2, 'Walking is the easiest way to reach 150 minutes a week.');
    boost('light-strength', 2, 'Strength training twice a week is part of the WHO guidance for every adult.');
    boost('yoga', 1, 'Good for flexibility and stress.');
  }

  /* ------------------------------------------------- children */

  const under3 = children.some((c) => c.days < 3 * 365);
  const play = children.some((c) => c.days >= 365 && c.days < 11 * 365);
  if (!under3) exclude('pram-walk', 'Needs a baby or toddler to take along.');
  if (!play) exclude('active-play', 'Needs a child old enough to play actively.');
  if (play) boost('active-play', 3, 'Active play counts as your exercise and your child’s at the same time.');
  if (stage === 'parent' && under3) boost('pram-walk', 2, 'Walking with your little one is an easy daily habit.');

  /* ------------------------------------------------- her answers */

  if (a.ex_limit === 'yes') {
    cap('gentle', 'Your doctor asked you to limit activity.');
    alert('warn', 'Your doctor asked you to limit activity',
      'Only gentle suggestions are shown. Follow what your doctor said over anything here.');
  }
  if (level === 'none') {
    factor('New to exercise');
    minutesScale *= 0.6;
    if (!pregnant) cap('moderate', 'Build up with moderate exercise before anything vigorous.');
    boost('brisk-walk', 1, 'Walking is the easiest place to start if you have not been active.');
    boost('gentle-walk', 1, 'Start with short walks and add a few minutes each week.');
  } else if (level === 'regular') {
    factor('Already active');
    minutesScale *= 1.15;
    boost('light-strength', 1, 'You can keep up the strength work you already do, with the changes noted.');
  } else if (!level) {
    missing.push('ex_level');
  }
  if (pelvic === 'pain' || pelvic === 'both' || /\bspd\b|pelvic girdle|symphysis/i.test(conditions)) {
    factor('Pelvic pain');
    excludeFlag('wideLeg', 'Wide-leg positions and deep squats can make pelvic pain worse.');
    exclude('side-leg-lift', 'Lifting the leg out to the side can aggravate pelvic pain.');
    note('swimming', 'Swim front crawl or with a float between your legs — the breaststroke kick can make pelvic pain worse.');
    boost('swimming', 2, 'Water supports the pelvis — usually comfortable with pelvic pain.');
    boost('pelvic-floor', 1, 'A strong pelvic floor helps stabilise a painful pelvis.');
  }
  if (pelvic === 'leak' || pelvic === 'both') {
    factor('Leaking urine');
    boost('pelvic-floor', 4, 'Daily pelvic floor exercises are the first treatment for leaking — most women improve within three months.');
    excludeFlag('impact', 'Running or jumping while you leak makes it worse — strengthen the pelvic floor first.');
  }
  if (stage === 'new-mother' && /diastasis|rectus divarication|tummy gap/i.test(conditions)) {
    boost('core-restore', 3, 'Deep core breathing is the right start for a tummy gap.');
    note('light-strength', 'Avoid sit-ups, crunches and full planks while you have a tummy gap.');
  }

  /* ------------------------------------------------- conditions */

  for (const c of CONDITIONS) {
    if (!c.re.test(conditions)) continue;
    if (c.pregnantOnly && !pregnant) continue;
    factor(`Condition: ${c.label}`);
    cap(c.cap, c.text);
    alert(c.cap === 'none' ? 'stop' : 'warn', `Because of ${c.label}`, c.text);
  }
  if (/asthma/i.test(conditions)) {
    factor('Asthma');
    for (const id of Object.keys(EXERCISES)) {
      if (rank(EXERCISES[id].intensity) >= rank('moderate')) note(id, 'Keep your reliever inhaler with you and warm up slowly.');
    }
  }
  if (/epilep|seizure/i.test(conditions)) {
    factor('Epilepsy');
    noteFlag('water', 'Never swim alone — always with someone who knows about your seizures.');
  }
  if (/diabet/i.test(conditions)) {
    factor('Diabetes');
    boost('post-meal-walk', 3, 'A short walk after meals is one of the most effective ways to lower blood sugar.');
    alert('info', 'Check your sugar around exercise',
      'If you take insulin or tablets, check before and after, and carry something sweet in case it drops.');
  }

  /* ------------------------------------------------- vitals */

  const bpFresh = fresh(v.systolic_on, today, 14) || fresh(v.diastolic_on, today, 14);
  const sys = bpFresh ? v.systolic : null;
  const dia = bpFresh ? v.diastolic : null;
  if (sys !== null || dia !== null) {
    const bp = `${sys ?? '–'}/${dia ?? '–'}`;
    if ((sys ?? 0) >= 160 || (dia ?? 0) >= 110) {
      cap('none', `Your last blood pressure was ${bp} — very high.`);
      alert('stop', 'Do not exercise — your blood pressure is very high',
        `Your last reading was ${bp}. Contact your clinician today${pregnant ? ' — in pregnancy this can be a sign of pre-eclampsia' : ''}.`);
    } else if ((sys ?? 0) >= 140 || (dia ?? 0) >= 90) {
      cap('gentle', `Your last blood pressure was ${bp} — high.`);
      alert('warn', 'Your blood pressure is high',
        `Your last reading was ${bp}. Keep to gentle movement and get it rechecked${pregnant ? ' within a day or two' : ''}.`);
    } else if ((sys ?? 0) >= 130 || (dia ?? 0) >= 85) {
      cap('light', `Your last blood pressure was ${bp} — on the high side.`);
      factor(`BP ${bp}, on the high side`);
    } else if (sys !== null && sys < 90) {
      cap('light', `Your last blood pressure was ${bp} — low.`);
      alert('info', 'Your blood pressure is low',
        'Get up slowly from lying or sitting, drink plenty, and stop if you feel faint.');
    } else {
      factor(`BP ${bp}, normal`);
    }
  } else if (pregnant) {
    missing.push('bp');
  }

  if (fresh(v.temp_c_on, today, 3) && v.temp_c != null) {
    if (v.temp_c >= 38) {
      cap('none', `You had a fever of ${v.temp_c} °C.`);
      alert('stop', 'Rest while you have a fever',
        `Your last temperature was ${v.temp_c} °C. No exercise until it has gone${pregnant ? ' — and tell your clinician about a fever in pregnancy' : ''}.`);
    } else if (v.temp_c >= 37.5) {
      cap('gentle', `Your temperature was raised (${v.temp_c} °C).`);
    }
  }

  if (fresh(v.heart_bpm_on, today, 14) && v.heart_bpm != null) {
    if (v.heart_bpm > 120) {
      cap('gentle', `Your resting heart rate was ${v.heart_bpm} bpm.`);
      alert('warn', 'Your resting heart rate is high', `${v.heart_bpm} beats a minute at rest — mention it to your clinician before exercising harder.`);
    } else if (v.heart_bpm > 100) {
      cap('light', `Your resting heart rate was ${v.heart_bpm} bpm.`);
      factor(`Resting heart rate ${v.heart_bpm}`);
    }
  }

  if (fresh(v.sugar_on, today, 30) && v.sugar != null) {
    if (v.sugar >= 95) {
      factor(`Glucose ${v.sugar} mg/dL, raised`);
      boost('post-meal-walk', 5, `Your last glucose was ${v.sugar} mg/dL. A walk after meals is the single best exercise for lowering it.`);
      boost('brisk-walk', 1, 'Regular walking improves how your body handles sugar.');
      boost('light-strength', 2, 'Working muscles take up sugar from the blood — strength work helps too.');
    } else if (v.sugar < 70) {
      factor(`Glucose ${v.sugar} mg/dL, low`);
      alert('info', 'Your blood sugar was low', 'Have a snack before exercising and carry something sweet.');
    } else {
      factor(`Glucose ${v.sugar} mg/dL`);
    }
  }
  if (h.hadGdm) {
    factor('Previous gestational diabetes');
    boost('post-meal-walk', 3, 'After gestational diabetes, walking after meals helps keep blood sugar steady.');
  }

  /* ------------------------------------------------- body size */

  if (bmi === null) {
    missing.push('size');
  } else {
    factor(`BMI ${bmi}${pregnant ? ' (before pregnancy)' : ''}`);
    if (bmiBand === 'under') {
      alert('info', 'Eat enough to cover your exercise',
        'Your weight is on the low side — keep sessions moderate and add a snack on active days.');
      exclude('jogging', 'With a low body weight, build strength before vigorous cardio.');
      boost('light-strength', 1, 'Strength work builds healthy muscle.');
    } else if (bmiBand === 'over') {
      boost('brisk-walk', 1, 'Regular walking helps keep weight gain on track.');
      boost('post-meal-walk', 1, 'Walking after meals helps manage weight and blood sugar.');
    } else if (bmiBand === 'obese' || bmiBand === 'severe') {
      excludeFlag('impact', 'High-impact moves are hard on the joints — low-impact cardio gives the same benefit.');
      boost('swimming', 3, 'Water supports your weight — the kindest cardio for joints.');
      boost('stationary-cycle', 2, 'Cycling is low-impact cardio that is easy to build up.');
      boost('post-meal-walk', 2, 'Walking after meals lowers blood sugar, which matters more at a higher weight.');
      minutesScale *= 0.85;
      if (bmiBand === 'severe') cap('moderate', 'Start with moderate activity and build up gradually.');
    }
  }

  /* ------------------------------------------------- symptoms */

  const flags = symptoms.filter((s) => RED_FLAGS.has(s.name));
  const earlyPostpartumBleed = stage === 'new-mother' && postpartumWeeks !== null && postpartumWeeks < 6;
  const stopFlags = flags.filter((s) => !(s.name === 'Bleeding' && earlyPostpartumBleed)
    && !(s.name === 'Reduced movement' && !pregnant));
  if (stopFlags.length) {
    const names = stopFlags.map((s) => s.name.toLowerCase()).join(', ');
    cap('none', `You logged ${names}.`);
    alert('stop', 'Stop exercising and contact your clinician',
      `You logged ${names}. These need checking before any exercise.`);
  }
  if (has('Bleeding') && earlyPostpartumBleed) {
    cap('gentle', 'You logged bleeding.');
    alert('warn', 'Watch the bleeding',
      'Some bleeding is normal for up to six weeks after a birth. If it gets heavier or bright red after activity, you are doing too much — rest, and call your clinician if it does not settle.');
  }
  if (has('Dizziness')) {
    cap('light', 'You logged dizziness.');
    alert('warn', 'Take it easy while you feel dizzy', 'Keep to light activity, drink water, and sit down at once if it comes on.');
    noteFlag('balance', 'Skip balance poses while you are getting dizzy.');
  }
  if (has('Vomiting')) cap('gentle', 'You logged vomiting — rest and fluids first.');
  if (symptoms.some((s) => s.intensity === 'severe' && !RED_FLAGS.has(s.name))) {
    cap('light', 'You logged a severe symptom.');
  }
  if (pregnant && week !== null && week >= 20 && has('Swelling') && (has('Headache') || (sys ?? 0) >= 140 || (dia ?? 0) >= 90)) {
    alert('warn', 'Swelling with headache or high blood pressure',
      'Together these can be a sign of pre-eclampsia. Get your blood pressure checked today.');
  }
  if (has('Back ache')) {
    factor('Back ache');
    boost('pelvic-tilt', 4, 'You logged back ache — pelvic tilts are the most reliable exercise for it.');
    boost('swimming', 2, 'Swimming takes the load off a sore back.');
    boost('prenatal-yoga', 2, 'Gentle yoga stretches ease back ache.');
    boost('postnatal-yoga', 1, 'Gentle yoga stretches ease back ache.');
    boost('side-leg-lift', 1, 'Stronger hips take strain off your lower back.');
  }
  if (has('Swelling')) {
    factor('Swelling');
    boost('ankle-pumps', 4, 'You logged swelling — ankle pumps with your feet up move the fluid out.');
    boost('swimming', 2, 'Water pressure helps reduce swelling in the legs.');
  }
  if (has('Cramps')) {
    factor('Cramps');
    boost('calf-stretch', 4, 'You logged cramps — stretching your calves before bed helps prevent night cramps.');
    if (pregnant) note('calf-stretch', 'This is for leg cramps. Cramping in the tummy is different — tell your clinician.');
  }
  if (has('Fatigue')) {
    factor('Tiredness');
    minutesScale *= 0.75;
    boost('gentle-walk', 2, 'You logged tiredness — a short walk often gives more energy than it takes.');
    boost('stretching', 1, 'A short stretch is an easy win on a tired day.');
  }
  if (has('Poor sleep')) {
    factor('Poor sleep');
    boost('relaxation', 4, 'You logged poor sleep — relaxing before bed helps you fall asleep sooner.');
    boost('breathing', 2, 'Slow breathing calms you down for sleep.');
    boost('brisk-walk', 1, 'Exercise earlier in the day improves sleep that night.');
  }
  if (has('Constipation')) {
    factor('Constipation');
    boost('gentle-walk', 3, 'You logged constipation — walking gets the bowels moving.');
    boost('post-meal-walk', 1, 'A walk after meals helps digestion.');
  }
  if (has('Nausea')) {
    factor('Nausea');
    preferMorningAvoid = true;
    boost('gentle-walk', 2, 'Fresh air and a short walk can settle nausea.');
    boost('breathing', 1, 'Slow breathing helps a wave of nausea pass.');
  }
  if (has('Heartburn')) {
    factor('Heartburn');
    boost('post-meal-walk', 1, 'Staying upright and walking after a meal helps with heartburn.');
    note('pelvic-tilt', 'Wait an hour after eating — bending forward on a full stomach brings heartburn on.');
    note('birth-ball', 'Sit upright rather than leaning forward if you have heartburn.');
  }
  if (has('Anxiety') || has('Low mood')) {
    factor(has('Low mood') ? 'Low mood' : 'Anxiety');
    boost('breathing', 4, 'You logged feeling anxious or low — slow breathing calms the body within minutes.');
    boost('relaxation', 2, 'A wind-down routine helps when your mind is busy.');
    boost('brisk-walk', 2, 'Regular walking lifts mood as well as some medicines do for mild low mood.');
    boost('pram-walk', 2, 'Daylight and movement help low mood.');
    boost('prenatal-yoga', 1, 'Yoga lowers stress.');
    boost('postnatal-yoga', 1, 'Yoga lowers stress.');
    boost('yoga', 2, 'Yoga lowers stress.');
  }

  /* ------------------------------------------------- check-ins */

  const logs = (ctx.logs || []).filter((l) => fresh(l.date, today, 7));
  const sleeps = logs.map((l) => Number(l.sleep_hours ?? l.sleepHours)).filter((n) => Number.isFinite(n) && n > 0);
  if (sleeps.length >= 2) {
    const avg = Math.round((sleeps.reduce((s, n) => s + n, 0) / sleeps.length) * 10) / 10;
    if (avg < 6) {
      factor(`Sleeping ${avg} h a night`);
      minutesScale *= 0.85;
      boost('relaxation', 3, `You have averaged ${avg} hours of sleep this week — a wind-down routine can help.`);
    }
  }
  const lowMoods = logs.filter((l) => ['Anxiety', 'Stress', 'Sad'].includes(l.mood)).length;
  if (lowMoods >= 2) {
    factor('Stressed or low in recent check-ins');
    boost('breathing', 3, `You checked in feeling stressed, anxious or sad ${lowMoods} times this week.`);
    boost('brisk-walk', 1, 'Moving outdoors is good for stress.');
    boost('gentle-walk', 1, 'Moving outdoors is good for stress.');
  }

  /* ------------------------------------------------- the ceiling */

  const binding = limits.reduce((lo, l) => (!lo || rank(l.level) < rank(lo.level) ? l : lo), null)
    || { level: 'moderate', why: '' };
  const ceiling = binding.level;
  const status = ceiling === 'none' ? 'paused'
    : alerts.some((x) => x.level === 'warn' || x.level === 'stop') || rank(ceiling) <= rank('light') ? 'caution' : 'ok';

  /* ------------------------------------------------- items */

  const timeFor = (id, ex) => {
    if (FIXED_TIME.has(id)) return ex.schedule.time;
    if (preferMorningAvoid && ex.schedule.time < '11:00') return '16:30';
    const pref = PREFERRED_TIME[a.ex_time];
    if (!pref) return ex.schedule.time;
    // relaxation-type items stay as they are; the rest move to when she has time
    return ex.category === 'relaxation' || ex.category === 'pelvic floor' ? ex.schedule.time : pref;
  };
  const roundTo5 = (n) => Math.max(5, Math.round(n / 5) * 5);

  const allowed = [];
  const avoid = [];
  for (const [id, ex] of Object.entries(EXERCISES)) {
    if (!ex.stages.includes(pregnant ? 'pregnant' : stage)) continue;
    if (excluded.has(id)) {
      avoid.push({ id, name: ex.name, why: excluded.get(id) });
      continue;
    }
    if (ceiling === 'none' ? !ex.restSafe : rank(ex.intensity) > rank(ceiling)) {
      avoid.push({ id, name: ex.name, why: ceiling === 'none' ? 'Paused — see the warning above.' : `Too strenuous for now: ${binding.why}` });
      continue;
    }
    const got = boosts.get(id) || [];
    const score = 1 + got.reduce((s, b) => s + b.points, 0);
    const reasons = [...new Set(got.sort((x, y) => y.points - x.points).map((b) => b.why))].slice(0, 3);
    const cautions = [...(notes.get(id) || [])];
    if (ex.flags.includes('outdoor')) cautions.push('Avoid the midday heat — go early morning or late afternoon, and drink water.');
    let minutes = ex.minutes;
    if (!ex.restSafe && ex.category !== 'pelvic floor') minutes = roundTo5(ex.minutes * minutesScale);
    if (ceiling === 'gentle' && ex.category === 'cardio') minutes = Math.min(minutes, 10);
    if (stage === 'new-mother' && postpartumWeeks !== null && postpartumWeeks < 2 && ex.category === 'cardio') minutes = Math.min(minutes, 10);
    allowed.push({
      id,
      name: ex.name,
      category: ex.category,
      intensity: ex.intensity,
      minutes,
      days: ex.schedule.days,
      time: timeFor(id, ex),
      benefit: ex.benefit,
      steps: ex.steps,
      reasons: reasons.length ? reasons : [ex.benefit],
      cautions,
      score,
    });
  }
  allowed.sort((x, y) => y.score - x.score || rank(x.intensity) - rank(y.intensity) || x.name.localeCompare(y.name));

  // the best few are her suggestions; the rest are fine but less fitting
  const strong = allowed.filter((i) => i.score >= 3);
  const top = (strong.length >= 3 ? strong : allowed).slice(0, 6);
  const more = allowed.filter((i) => !top.includes(i));

  /* ------------------------------------------------- weekly target */

  const perWeek = (i) => i.minutes * (i.days ? i.days.length : 7);
  const counted = top.filter((i) => rank(i.intensity) >= rank('light') && i.category !== 'relaxation');
  const plannedMinutes = counted.reduce((s, i) => s + perWeek(i), 0);
  const weekly = ceiling === 'none'
    ? { target: 0, planned: 0, text: 'Rest for now. Breathing and relaxation are fine.' }
    : rank(ceiling) >= rank('moderate')
      ? { target: 150, planned: plannedMinutes, text: 'Aim for 150 minutes a week of moderate activity — about 30 minutes, five days a week.' }
      : ceiling === 'light'
        ? { target: 75, planned: plannedMinutes, text: 'Short, light sessions most days. Build towards 150 minutes a week once you are able.' }
        : { target: 30, planned: plannedMinutes, text: 'Gentle movement only for now — a few minutes at a time is enough.' };

  /* ------------------------------------------------- review date */

  // the next day her suggestions would change on their own — a sensible end for a series
  let reviewOn = addDays(today, 28);
  const lmpMarks = [16, 20, 28, 32, 34, 37, 41];
  if (pregnant && week !== null) {
    const next = lmpMarks.find((m) => m > week);
    if (next) reviewOn = addDays(ctx.lmp, next * 7);
    if (week >= 41) reviewOn = addDays(today, 7);
  } else if (stage === 'new-mother' && youngest) {
    const marks = [2, 6, 8, 12].filter((m) => m * 7 > youngest.days);
    if (marks.length) reviewOn = addDays(String(youngest.dob).slice(0, 10), marks[0] * 7);
  }
  if (daysBetween(today, reviewOn) < 7) reviewOn = addDays(today, 7);
  if (daysBetween(today, reviewOn) > 56) reviewOn = addDays(today, 56);

  /* ------------------------------------------------- questions */

  const questions = QUESTIONS
    .filter((q) => q.stages.includes(pregnant ? 'pregnant' : stage))
    .map((q) => ({
      id: q.id,
      text: q.text,
      hint: q.hint || null,
      options: q.options.map(([value, label]) => ({ value, label })),
      answer: a[q.id] ?? null,
    }));
  const askable = new Set(questions.map((q) => q.id));
  for (const q of questions) if (q.answer === null && !missing.includes(q.id)) missing.push(q.id);

  const order = { stop: 0, warn: 1, info: 2 };
  alerts.sort((x, y) => order[x.level] - order[y.level]);

  return {
    today,
    status,
    ceiling,
    ceilingLabel: LEVEL_WORD[ceiling],
    ceilingWhy: binding.why,
    alerts,
    items: top,
    more,
    avoid,
    weekly,
    reviewOn,
    factors,
    context: {
      stage,
      pregnant,
      pregnancyWeek: week,
      trimester,
      postpartumWeeks,
      delivery,
      bmi,
      bmiBand,
      age,
      children: children.map((c) => ({ ageMonths: Math.floor(c.days / 30.44) })),
    },
    questions,
    missing: missing.filter((m) => !m.startsWith('ex_') || askable.has(m)),
  };
}

/* ------------------------------------------------------- persistence */

const ANSWERS = Object.fromEntries(QUESTIONS.map((q) => [q.id, new Set(q.options.map(([v]) => v))]));

/** Only known questions, only their listed answers — or null to clear. */
function cleanAnswers(body) {
  const out = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (!ANSWERS[key]) continue;
    if (value === null || value === '') out[key] = null;
    else if (ANSWERS[key].has(String(value))) out[key] = String(value);
  }
  return out;
}

module.exports = {
  evaluate,
  cleanAnswers,
  LEVELS,
  exerciseIds: Object.keys(EXERCISES),

  /** Everything the rules need about one account, read in one go. */
  async contextFor(userId) {
    // required lazily so the pure engine above can be tested with no database
    const db = require('../config/db');
    const symptomModel = require('./symptomModel');
    const COLS = ['systolic', 'diastolic', 'sugar', 'weight_kg', 'temp_c', 'heart_bpm'];
    const newest = (col) => `(SELECT ${col} FROM vitals WHERE user_id = $1 AND ${col} IS NOT NULL
       ORDER BY date DESC, id DESC LIMIT 1) AS ${col},
       (SELECT date FROM vitals WHERE user_id = $1 AND ${col} IS NOT NULL
       ORDER BY date DESC, id DESC LIMIT 1) AS ${col}_on`;

    const [user, pregnancy, children, vitals, symptoms, logs] = await Promise.all([
      db.one('SELECT * FROM users WHERE id = $1', [userId]),
      db.one('SELECT lmp, height_cm, pre_weight_kg FROM pregnancies WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [userId]),
      db.sql('SELECT id, dob FROM children WHERE user_id = $1 ORDER BY dob DESC', [userId]),
      db.one(`SELECT ${COLS.map(newest).join(', ')}`, [userId]).catch(() => null),
      symptomModel.all(userId),
      db.sql('SELECT date, mood, sleep_hours FROM daily_logs WHERE user_id = $1 ORDER BY date DESC LIMIT 7', [userId])
        .catch(() => []),
    ]);
    if (!user) return null;

    const day = (d) => (d instanceof Date ? iso(d) : d ? String(d).slice(0, 10) : null);
    const v = vitals || {};
    for (const c of COLS) v[`${c}_on`] = day(v[`${c}_on`]);

    return {
      today: iso(new Date()),
      stage: user.stage,
      age: Number.isFinite(user.age) ? user.age : null,
      dob: day(user.dob),
      conditions: user.conditions || '',
      intake: user.intake && typeof user.intake === 'object' ? user.intake : {},
      lmp: day(pregnancy?.lmp),
      heightCm: pregnancy?.height_cm || user.height_cm || null,
      preWeightKg: pregnancy?.pre_weight_kg || null,
      weightKg: user.weight_kg || null,
      children: children.map((c) => ({ id: String(c.id), dob: day(c.dob) })),
      vitals: v,
      symptoms,
      logs: logs.map((l) => ({ date: day(l.date), mood: l.mood, sleep_hours: l.sleep_hours })),
    };
  },

  /** Store her answers beside the rest of her questionnaire. A null clears one. */
  async saveAnswers(userId, body) {
    const db = require('../config/db');
    const clean = cleanAnswers(body);
    const set = Object.fromEntries(Object.entries(clean).filter(([, val]) => val !== null));
    const drop = Object.keys(clean).filter((k) => clean[k] === null);
    await db.run(
      `UPDATE users SET intake = (COALESCE(intake, '{}'::jsonb) || $2::jsonb) - $3::text[]
        WHERE id = $1`,
      [userId, JSON.stringify(set), drop],
    );
    return clean;
  },

  async planFor(userId) {
    const ctx = await this.contextFor(userId);
    return ctx ? evaluate(ctx) : null;
  },
};
