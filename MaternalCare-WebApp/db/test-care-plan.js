/**
 * Care plan, exercise and history rules against the cases the audit of
 * December 2026 found wrong. No database needed, but the models open a
 * connection pool when they load, so any address will do for one.
 *
 *   npm run plan:test
 */
process.env.DATABASE_URL ||= 'postgres://nobody@127.0.0.1:1/none';
const { check, section, done } = require('./test-clinical-rules');
const clinical = require('../clinical/index.mjs');
const riskModel = require('../models/riskModel');
const intakeModel = require('../models/intakeModel');
const guidanceModel = require('../models/guidanceModel');
const { evaluate } = require('../models/exercisePlanModel');

const TODAY = '2026-12-11';
const dayAt = (days) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
const s = (...names) => names.map((n) => (typeof n === 'string' ? { name: n, intensity: 'mid', daysPresent: 1 } : n));

/** One mother, through the care plan the way the app builds it. */
function carePlan({
  stage = 'pregnant', week = null, vitals = {}, symptoms = [], conditions = '', bloodGroup = '', allergies = null, age = 26, lang = 'en', intake = {}, since = null,
}) {
  const history = intakeModel.historyFor({ intake, allergies });
  const risk = riskModel.present(clinical.assessPerson({
    stage, week, postpartumDays: since, ageYears: age, vitals, symptoms, conditions, bloodGroup, history,
  }, lang), lang);
  const plan = guidanceModel.build({
    stage,
    week,
    trimester: week === null ? null : week < 14 ? 1 : week < 28 ? 2 : 3,
    risk,
    vitals: { sugar: null, ...vitals },
    conditionsText: conditions,
    bloodGroup,
    history,
    log: null,
    symptoms,
    weightGain: null,
  });
  const all = [...plan.lifestyle, ...plan.nutrition, ...plan.exercise];
  return { plan, risk, all, text: all.map((i) => `${i.title} ${i.text}`).join('\n') };
}
const exercise = (o) => evaluate({
  today: TODAY, stage: 'pregnant', intake: {}, children: [], symptoms: [], logs: [], vitals: {}, lmp: o.week ? dayAt(o.week * 7) : null, age: 26, ...o,
});
const allowed = (p) => [...p.items, ...p.more].map((i) => i.id);
const bp = (systolic, diastolic, ago = 1) => ({ systolic, diastolic, systolic_on: dayAt(ago), diastolic_on: dayAt(ago) });

section('care plan: what cannot wait comes first');
{
  const danger = [
    ['170/115 in pregnancy', { week: 32, vitals: { systolic: 170, diastolic: 115 } }],
    ['170/115 three weeks after a birth', { stage: 'new-mother', since: 21, vitals: { systolic: 170, diastolic: 115 } }],
    ['heavy bleeding at 32 weeks', { week: 32, symptoms: s({ name: 'Bleeding', intensity: 'severe', daysPresent: 1 }) }],
    ['reduced movement', { week: 34, symptoms: s('Reduced movement') }],
    ['a fit', { week: 30, symptoms: s('I had a fit') }],
    ['temperature 39 after a loss', { stage: 'loss', vitals: { temp_c: 39 } }],
    ['sugar 390', { week: 24, vitals: { sugar: 390 } }],
    ['chest pain', { week: 24, symptoms: s('chest pain') }],
    ['severe headache, planning', { stage: 'planning', symptoms: s('Severe headache') }],
  ];
  for (const [name, who] of danger) {
    const { plan, text, risk } = carePlan(who);
    check(`${name}: urgent on top`, plan.lifestyle[0].priority === 'urgent' && plan.lifestyle[0].title === risk.findings[0].title, plan.lifestyle[0].title);
    check(`${name}: never "within the week"`, !/check-up within the week|nothing to chase|keep logging twice/i.test(text));
    check(`${name}: told to rest, no programme`, /^Rest until/.test(plan.exercise[0].title) && !/150 minutes|start anything new/i.test(text), plan.exercise[0].title);
  }
  const bn = carePlan({ week: 32, lang: 'bn', vitals: { systolic: 170, diastolic: 115 } });
  check('the urgent item is in Bangla for a Bangla reader', /[ঀ-৿]/.test(bn.plan.lifestyle[0].title) && /[ঀ-৿]/.test(bn.plan.lifestyle[0].text));
}

section('care plan: food');
{
  const nuts = carePlan({ week: 26, vitals: { systolic: 132, diastolic: 86, sugar: 130 }, allergies: 'Peanuts, egg, milk' });
  const food = nuts.plan.nutrition.filter((i) => !/allergic/i.test(i.title)).map((i) => i.text).join(' ');
  check('allergy to nuts, egg and milk: none are suggested', !/\bnuts?\b|\begg\b|yoghurt|glass of milk/i.test(food), food.slice(0, 160));
  check('and she is told they were left out', nuts.plan.nutrition.some((i) => /left out/.test(i.title)));
  check('"no known allergies" removes nothing', !carePlan({ week: 26, allergies: 'No known food allergies' }).plan.nutrition.some((i) => /left out/.test(i.title)));
  check('allergy to coconut is not allergy to nuts', !carePlan({ week: 26, allergies: 'coconut' }).plan.nutrition.some((i) => /left out/.test(i.title)));
  const kidney = carePlan({ week: 26, conditions: 'Kidney disease, high blood pressure' });
  check('kidney disease: not told to eat bananas and spinach', !kidney.plan.nutrition.some((i) => /more potassium/i.test(i.title)) && kidney.plan.nutrition.some((i) => /kidney diet/i.test(i.title)));
  check('kidney disease: protein and fluid are for her doctor', kidney.plan.targets.filter((t) => ['protein', 'fluid'].includes(t.key)).every((t) => t.amount === 'As prescribed'));
  const thal = carePlan({ week: 20, conditions: 'Thalassaemia' });
  check('thalassaemia: not told to take iron', !/Take iron where/.test(thal.text) && /ferritin/.test(thal.text));
  const low = carePlan({ week: 26, vitals: { sugar: 62 } });
  check('low sugar: told to eat, not to cut carbohydrate', /skip a meal/.test(low.text) && !/Spread the carbohydrate/.test(low.text));
  const lowBp = carePlan({ week: 26, vitals: { systolic: 88, diastolic: 58 } });
  check('low blood pressure: not told to cut salt', !/salt down/i.test(lowBp.text));
  const none = carePlan({ week: 26, conditions: 'No diabetes. Mother has hypertension', vitals: { systolic: 112, diastolic: 70 } });
  check('"No diabetes, mother has hypertension": neither is hers', !/carbohydrate|salt/i.test(none.text));
}

section('care plan: nothing false for her stage');
{
  const loss = carePlan({ stage: 'loss', age: 27, vitals: { systolic: 112, diastolic: 72 } });
  const all = `${loss.text} ${loss.plan.targets.map((t) => `${t.label} ${t.why}`).join(' ')}`;
  check('after a loss: nothing about a baby, kicks or trimesters', !/\b(the|your) baby\b|trimester|kicks|movements|breastfe|bump/i.test(all), all.match(/.{30}(the|your) baby.{20}|trimester|bump/i)?.[0]);
  check('after a loss: danger signs and support', /pad in an hour/.test(all) && /not your fault/i.test(all));
  const pp = carePlan({ stage: 'new-mother', since: 30, vitals: { systolic: 150, diastolic: 95 } });
  check('after a birth: no "baby moving less" or "under the bump"', !/moving less|bump|reduced movement/i.test(pp.text));
  const unknown = carePlan({ week: 20 });
  check('no blood pressure on record: asked to have it measured, not called fine', /blood pressure measured/i.test(unknown.text) && !/within range/.test(unknown.text));
  check('Rh negative from the blood group: anti-D', /anti-D/.test(carePlan({ week: 26, bloodGroup: 'A−' }).text));
  check('Rh positive: no anti-D', !/anti-D/.test(carePlan({ week: 26, bloodGroup: 'A+' }).text));
  check('hepatitis B: birth-dose vaccine', /within 24 hours/.test(carePlan({ week: 30, conditions: 'HBsAg positive' }).text));
  check('praevia: no 150 minutes', !/150 minutes/.test(carePlan({ week: 30, conditions: 'placenta previa', vitals: { systolic: 110, diastolic: 70 } }).text));
  check('every item has a title, text and a reason', loss.all.concat(pp.all, unknown.all).every((i) => i.title && i.text && i.why && ['urgent', 'high', 'normal'].includes(i.priority)));
}

section('exercise: conditions and readings that limit it');
{
  const top = (p, level) => clinical && ['none', 'gentle', 'light', 'moderate', 'vigorous'].indexOf(p.ceiling) <= ['none', 'gentle', 'light', 'moderate', 'vigorous'].indexOf(level);
  const limited = [
    ['kidney disease', { conditions: 'chronic kidney disease' }, 'light'],
    ['deep vein thrombosis', { conditions: 'DVT last year' }, 'gentle'],
    ['thalassaemia', { conditions: 'thalassemia' }, 'light'],
    ['baby growing slowly', { conditions: 'IUGR' }, 'gentle'],
    ['cholestasis', { conditions: 'obstetric cholestasis' }, 'light'],
    ['sickle cell', { conditions: 'sickle cell disease' }, 'light'],
    ['pulmonary hypertension', { conditions: 'pulmonary hypertension' }, 'none'],
    ['chest pain', { symptoms: s('chest pain') }, 'none'],
    ['leaking fluid', { symptoms: s('water is leaking') }, 'none'],
    ['one painful swollen leg', { symptoms: s('one leg is swollen and painful') }, 'none'],
    ['sugar 390', { vitals: { sugar: 390, sugar_on: dayAt(0) } }, 'none'],
    ['sugar 50', { vitals: { sugar: 50, sugar_on: dayAt(0) } }, 'none'],
    ['pulse 140', { vitals: { heart_bpm: 140, heart_bpm_on: dayAt(0) } }, 'none'],
    ['blood pressure 75/45', { vitals: bp(75, 45) }, 'none'],
    ['baby’s heart rate 90', { vitals: { fetal_bpm: 90, fetal_bpm_on: dayAt(0) } }, 'none'],
    ['temperature 34', { vitals: { temp_c: 34, temp_c_on: dayAt(0) } }, 'none'],
    ['age 15', { age: 15 }, 'light'],
    ['age 13', { age: 13 }, 'gentle'],
    ['words nobody recognises', { symptoms: s('my zzkt feels qwerty') }, 'light'],
    ['165/112 a month ago, not measured since', { vitals: bp(165, 112, 30) }, 'gentle'],
  ];
  for (const [name, who, level] of limited) {
    const p = exercise({ week: 26, ...who });
    check(`${name}: at most ${level}`, top(p, level) && p.status !== 'ok', `${p.ceiling} ${p.status}`);
  }
  const fine = [
    ['"no heart disease, no diabetes"', { conditions: 'No heart disease, no diabetes' }],
    ['father has kidney disease', { conditions: 'Father has kidney disease' }],
    ['pre-eclampsia in the last pregnancy', { conditions: 'pre-eclampsia in last pregnancy' }],
  ];
  for (const [name, who] of fine) check(`${name}: not limited`, exercise({ week: 20, vitals: bp(112, 70), ...who }).ceiling === 'moderate');
  const loss = exercise({ stage: 'loss' });
  check('after a loss: light at most, with something to offer', loss.ceiling === 'light' && loss.items.length >= 3, loss.items.map((i) => i.id).join(' '));
  check('after a loss: no pram, no running', !allowed(loss).some((id) => ['pram-walk', 'jogging', 'birth-ball', 'swimming'].includes(id)));
  check('after a loss: no baby in the words', !/\bbaby\b|bump|trimester/i.test(JSON.stringify([loss.items.map((i) => [i.name, i.reasons, i.steps, i.benefit]), loss.alerts])), JSON.stringify(loss.items.map((i) => i.reasons)).slice(0, 200));
  const sad = exercise({ week: 20, symptoms: s('I want to die') });
  check('a private entry pauses without being named', sad.ceiling === 'none' && !/die|suicid|harm/i.test(sad.alerts[0].text.split('.')[0]), sad.alerts[0].text);
}

/*
 * 1,014 women from the published UCI "Maternal Health Risk" set, which the
 * risk model is trained on. It came from rural clinics in Bangladesh. Its
 * labels are one team's judgement and its glucose is not marked as fasting
 * (nobody in it is under 108 mg/dL), so agreement is not the test. What is:
 * nobody they called high risk may come out low here.
 */
section('published dataset: nobody it calls high risk is called low');
{
  const file = require('path').join(__dirname, '..', 'ml-service', 'data', 'maternal-health-risk.csv');
  const rows = require('fs').readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
  const today = dayAt(0);
  const judge = ([age, sys, dia, bs, f, hr], sugar = true) => clinical.assessPerson({
    stage: 'pregnant', week: 28, ageYears: Number(age), symptoms: [], today,
    vitals: {
      systolic: Number(sys), diastolic: Number(dia), systolic_on: today,
      sugar: sugar ? Math.round(Number(bs) * 18) : null, sugar_on: today,
      temp_c: Math.round((Number(f) - 32) / 0.18) / 10, temp_c_on: today,
      heart_bpm: Number(hr), heart_bpm_on: today,
    },
  });
  const high = rows.filter((r) => r[6] === 'high risk');
  check(`all ${high.length} women labelled high risk`, high.length > 200 && high.every((r) => judge(r).level !== 'low'), high.filter((r) => judge(r).level === 'low').slice(0, 5));
  check('every pressure of 140/90 or more is for today at the latest', rows.filter((r) => +r[1] >= 140 || +r[2] >= 90).every((r) => clinical.atLeast(judge(r).urgency, 'today')));
  check('every pressure of 160/110 or more is an emergency', rows.filter((r) => +r[1] >= 160 || +r[2] >= 110).every((r) => judge(r).urgency === 'emergency'), rows.filter((r) => (+r[1] >= 160 || +r[2] >= 110) && judge(r).urgency !== 'emergency').map((r) => [r.join(' '), judge(r).urgency, judge(r).vitals[0]]));
  const calm = rows.filter((r) => +r[1] >= 90 && +r[1] < 130 && +r[2] >= 60 && +r[2] < 85 && +r[4] < 99 && +r[5] >= 50 && +r[5] <= 100 && +r[0] >= 18 && +r[0] < 35);
  check(`and ${calm.length} with ordinary pressure, pulse and temperature raise nothing (glucose left out)`, calm.length > 100 && calm.every((r) => judge(r, false).urgency === 'none'), calm.filter((r) => judge(r, false).urgency !== 'none').slice(0, 5));
}

done();
