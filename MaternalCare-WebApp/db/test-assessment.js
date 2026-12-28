/**
 * The one assessment card, for every stage, tested without a database.
 *
 *   npm run assess:test
 */
// the models open a pool when they load; nothing here asks it anything
process.env.DATABASE_URL ||= 'postgres://none@127.0.0.1:1/none';
const { check, section, done } = require('./test-clinical-rules');
const clinical = require('../clinical/index.mjs');
const riskModel = require('../models/riskModel');
const { build, mildNames } = require('../models/assessmentModel');

const now = new Date();
const day = (ago = 0) => { const d = new Date(now - ago * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const bp = (systolic, diastolic, ago = 0) => ({ systolic, diastolic, systolic_on: day(ago), diastolic_on: day(ago) });
const signs = (...names) => names.map((name) => ({ name, intensity: 'mid', daysPresent: 1 }));

function card(person, { lang = 'en', forDoctor = false, child = null, history = {} } = {}) {
  const raw = clinical.assessPerson({ ageYears: 27, today: day(), history, ...person }, lang);
  return build({ raw, rules: riskModel.present(raw, lang), history, child, lang, forDoctor });
}
function kid({ ageMonths = 14, gender = 'male', growth = [], symptoms = [], log = {}, vaccines } = {}, lang = 'en') {
  const a = clinical.assessChild({ ageMonths, symptoms, log, today: day() }, lang);
  return { name: 'Ayaan', gender, ageMonths, growth, vaccines, care: { ...a, noted: mildNames(a.judged) } };
}
const topic = (c, id) => c.topics.find((t) => t.id === id);

section('pregnant');
let c = card({ stage: 'pregnant', week: 30, vitals: bp(145, 92) });
check('145/92: high on the line, seen today, blood pressure first', c.people[0].level === 'high' && c.people[0].score === 65 && c.people[0].urgency === 'today' && c.topics[0].id === 'bp' && c.topics[0].tone === 'high', c);
check('no sugar reading is "not measured", never fine', topic(c, 'sugar').tone === 'none' && topic(c, 'sugar').status === 'Not measured', topic(c, 'sugar'));
check('nothing logged is not called safe', topic(c, 'signs').tone === 'none', topic(c, 'signs'));
c = card({ stage: 'pregnant', week: 20, vitals: bp(112, 70, 3) });
check('a calm record: low, and when it was measured', c.people[0].level === 'low' && c.people[0].urgency === 'none' && topic(c, 'bp').items[0].when === 'Measured 3 days ago', c.people);
c = card({ stage: 'pregnant', week: 20, vitals: {} });
check('no blood pressure: the line is empty and it asks for one', c.people[0].level === 'unknown' && c.people[0].fill === 0 && c.people[0].score === null && /Measure your blood pressure/.test(c.people[0].action.label), c.people);
c = card({ stage: 'pregnant', week: 20, vitals: bp(112, 70) }, { history: { multiples: 'triplets', hadPreeclampsia: true } });
check('high risk with nothing urgent says to keep check-ups', c.people[0].level === 'high' && c.people[0].urgency === 'none' && /closer watching/.test(c.people[0].action.text), c.people);
check('history lists each thing', topic(c, 'history').items.length === 2, topic(c, 'history'));
c = card({ stage: 'pregnant', week: 20, vitals: bp(132, 84) });
check('a slightly raised pressure is not "nothing worrying"', /keep an eye/.test(c.people[0].action.text) && topic(c, 'bp').tone === 'medium', c.people);
c = card({ stage: 'pregnant', week: 42, vitals: bp(112, 70) });
check('42 weeks is on the week, not among her symptoms', topic(c, 'week').tone === 'high' && topic(c, 'signs').tone === 'none', c.topics.map((t) => [t.id, t.tone]));
c = card({ stage: 'pregnant', week: 20, vitals: bp(112, 70), symptoms: signs('Fatigue') });
check('ordinary tiredness is listed, and calm', topic(c, 'signs').tone === 'low' && topic(c, 'signs').items[0].name === 'Fatigue', topic(c, 'signs'));

section('private');
c = card({ stage: 'new-mother', postpartumDays: 40, vitals: bp(112, 70), symptoms: signs('I want to kill myself') });
check('it leads the card without being named on it', c.people[0].urgency === 'emergency' && c.people[0].reasons.length === 0 && topic(c, 'signs').items[0].private === true, c.people);

section('planning, and after a loss');
c = card({ stage: 'planning', vitals: bp(112, 70) }, { history: { folicAcid: 'not-yet' } });
check('folic acid not started is on the list', topic(c, 'folic').tone === 'medium' && !topic(c, 'week'), topic(c, 'folic'));
c = card({ stage: 'loss', vitals: bp(112, 70) });
check('nothing about a week or a baby after a loss', !topic(c, 'week') && !/baby|week of/i.test(JSON.stringify(c)), c);

section('with a child');
const row = (age_months, m, ago = 0) => ({ age_months, date: day(ago), weight_kg: null, height_cm: null, head_cm: null, ...m });
c = card({ stage: 'parent', vitals: bp(112, 70) }, { child: kid({ growth: [row(14, { weight_kg: 10.1, height_cm: 71 })] }) });
check('a short child leads for a parent, this week, and says why', c.people[0].who === 'child' && c.people[0].urgency === 'soon' && c.people[0].level === 'medium' && /Ayaan: Height/.test(c.people[0].reasons[0]), c.people);
check('no made-up score for a child', c.people[0].score === null);
check('weight fine, height below, head not measured', topic(c, 'growth').items.map((i) => i.status).join('|') === 'Fine for age|Below age|Not measured', topic(c, 'growth'));
c = card({ stage: 'parent', vitals: bp(112, 70) }, { child: kid({ growth: [row(13, { height_cm: 77 }, 30), row(14, { weight_kg: 10.1 })] }) });
check('a weight on its own does not lose the height before it', topic(c, 'growth').items[1].status === 'Fine for age', topic(c, 'growth').items);
c = card({ stage: 'parent', vitals: bp(112, 70) }, { child: kid({ growth: [row(5, { height_cm: 55 }, 270)] }) });
check('a height from nine months ago is not judged', c.people[0].urgency === 'none' && topic(c, 'growth').items[1].status === 'Measure again', c.people);
c = card({ stage: 'parent', vitals: bp(112, 70) }, { child: kid({ gender: null, growth: [row(14, { height_cm: 71 })] }) });
check('no curve is guessed when boy or girl is not known', topic(c, 'growth').tone === 'none' && c.people[0].urgency === 'none', topic(c, 'growth'));
c = card({ stage: 'parent', vitals: bp(172, 116) }, { child: kid() });
check('her own 172/116 comes before a well child', c.people[0].who === 'self' && c.people[0].urgency === 'today' && c.topics[0].id === 'bp', c.people);
c = card({ stage: 'new-mother', postpartumDays: 49, vitals: bp(112, 70) }, { child: kid({ ageMonths: 1.6, symptoms: signs('Fever') }) });
check('a baby with a fever comes before a well mother', c.people[0].who === 'child' && c.people[0].level === 'high' && c.people[1].who === 'self' && c.topics[0].who === 'child', c.people);
c = card({ stage: 'new-mother', postpartumDays: 49, vitals: bp(112, 70) }, { child: kid({ ageMonths: 1.6 }) });
check('both well: her own line first', c.people[0].who === 'self' && c.people.length === 2, c.people);
c = card({ stage: 'parent', vitals: bp(112, 70) }, { child: kid({ vaccines: { known: true, overdue: ['MR 1'] } }) });
check('an overdue dose is named', topic(c, 'vaccines').tone === 'medium' && /MR 1/.test(topic(c, 'vaccines').items[0].text), topic(c, 'vaccines'));

section('the clinician');
c = card({ stage: 'pregnant', week: 30, ageYears: null, vitals: bp(145, 92), conditions: 'asthma' }, { forDoctor: true });
check('sentences are about her, with no advice to her', !/\byou\b|\byour\b/i.test(JSON.stringify(c)), JSON.stringify(c).match(/.{40}\byour?\b.{30}/gi));

section('Bangla');
for (const stage of ['pregnant', 'new-mother', 'planning', 'parent']) {
  c = card({ stage, week: stage === 'pregnant' ? 30 : null, vitals: bp(145, 92), symptoms: signs('Fever') }, { lang: 'bn', history: { folicAcid: 'no' }, child: stage === 'parent' ? kid({ growth: [row(14, { height_cm: 71 })] }, 'bn') : null });
  const said = [...c.people.flatMap((p) => [p.label, p.action.label, p.action.text, ...p.reasons]), ...c.topics.flatMap((t) => [t.title, t.status, ...t.items.flatMap((i) => [i.name, i.text, i.when, i.status])])].filter(Boolean);
  check(`${stage}: every line is in Bangla`, said.every((s) => /[ঀ-৿]/.test(s)) && !/undefined|\{\w+\}/.test(JSON.stringify(c)), said.filter((s) => !/[ঀ-৿]/.test(s)));
}

done();
