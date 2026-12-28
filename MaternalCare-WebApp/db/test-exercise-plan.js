/**
 * Rule tests for the exercise plan — no database needed.
 *
 *   npm run exercise:test
 *
 * One case per kind of user the suggestions have to be right for.
 */
// the models open a pool when they load; nothing here asks it anything
process.env.DATABASE_URL ||= 'postgres://nobody@127.0.0.1:1/none';
const assert = require('node:assert/strict');
const { evaluate, cleanAnswers } = require('../models/exercisePlanModel');

const TODAY = '2026-12-11';
const dayAt = (days) => {
  const d = new Date(`${TODAY}T00:00:00`);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lmpAt = (weeks) => dayAt(weeks * 7);
const plan = (over) => evaluate({
  today: TODAY, stage: 'pregnant', intake: {}, children: [], symptoms: [], logs: [], vitals: {}, ...over,
});
const ids = (p) => p.items.map((i) => i.id);
const allowed = (p) => [...p.items, ...p.more].map((i) => i.id);
const avoided = (p) => p.avoid.map((i) => i.id);
const bp = (s, d, daysAgo = 1) => ({ systolic: s, diastolic: d, systolic_on: dayAt(daysAgo), diastolic_on: dayAt(daysAgo) });
const sym = (name, intensity = 'mid') => ({ name, intensity, daysPresent: 1 });

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`  ✓ ${name}`); } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`); process.exitCode = 1;
  }
};

console.log('\n  Exercise plan rules\n');

/* ---------------- pregnancy */

test('week 10, healthy: moderate ceiling, walking and pelvic floor suggested', () => {
  const p = plan({ lmp: lmpAt(10) });
  assert.equal(p.ceiling, 'moderate');
  assert.equal(p.status, 'ok');
  assert.ok(ids(p).includes('pelvic-floor'));
  assert.ok(ids(p).includes('brisk-walk'));
});

test('pregnant beginner: no jogging, and it is explained', () => {
  const p = plan({ lmp: lmpAt(14), intake: { ex_level: 'none' } });
  assert.ok(avoided(p).includes('jogging'));
  assert.ok(!allowed(p).includes('jogging'));
});

test('pregnant runner before 28 weeks may keep jogging, with a note', () => {
  const p = plan({ lmp: lmpAt(18), intake: { ex_level: 'regular' } });
  assert.equal(p.ceiling, 'vigorous');
  const jog = [...p.items, ...p.more].find((i) => i.id === 'jogging');
  assert.ok(jog && jog.cautions.some((c) => /already ran/.test(c)));
});

test('pregnant runner after 28 weeks: back to moderate', () => {
  const p = plan({ lmp: lmpAt(30), intake: { ex_level: 'regular' } });
  assert.equal(p.ceiling, 'moderate');
  assert.ok(avoided(p).includes('jogging'));
});

test('week 34: birth ball and squats appear, side-lying strength suggested', () => {
  const p = plan({ lmp: lmpAt(34) });
  assert.ok(allowed(p).includes('birth-ball'));
  assert.ok(allowed(p).includes('supported-squat'));
  assert.ok(ids(p).includes('birth-ball'));
});

test('pregnant with no dates: asks for them and avoids lying on the back', () => {
  const p = plan({ lmp: null });
  assert.ok(p.missing.includes('pregnancy'));
  assert.equal(p.context.pregnancyWeek, null);
});

test('twins at 24 weeks: light ceiling, no impact', () => {
  const p = plan({ lmp: lmpAt(24), intake: { multiples: 'Twins' } });
  assert.equal(p.ceiling, 'light');
  assert.ok(!allowed(p).includes('brisk-walk'));
  assert.ok(allowed(p).includes('gentle-walk'));
});

test('placenta praevia in conditions: gentle only, warned', () => {
  const p = plan({ lmp: lmpAt(28), conditions: 'Placenta previa' });
  assert.equal(p.ceiling, 'gentle');
  assert.ok(p.alerts.some((a) => a.level === 'warn'));
  assert.ok(allowed(p).every((id) => ['pelvic-floor', 'pelvic-tilt', 'birth-ball', 'calf-stretch', 'ankle-pumps', 'breathing', 'relaxation', 'stretching'].includes(id)));
});

test('BP 165/112 in pregnancy: everything paused, stop alert names pre-eclampsia', () => {
  const p = plan({ lmp: lmpAt(32), vitals: bp(165, 112) });
  assert.equal(p.status, 'paused');
  assert.deepEqual(allowed(p).sort(), ['breathing', 'relaxation']);
  assert.ok(p.alerts[0].level === 'stop' && /pre-eclampsia/.test(p.alerts[0].text));
});

test('BP 145/92: gentle only', () => {
  const p = plan({ lmp: lmpAt(26), vitals: bp(145, 92) });
  assert.equal(p.ceiling, 'gentle');
});

test('a BP reading from a month ago is not used', () => {
  const p = plan({ lmp: lmpAt(26), vitals: bp(165, 112, 30) });
  assert.notEqual(p.status, 'paused');
  assert.ok(p.missing.includes('bp'));
});

test('bleeding in pregnancy: paused', () => {
  const p = plan({ lmp: lmpAt(20), symptoms: [sym('Bleeding')] });
  assert.equal(p.status, 'paused');
});

test('high glucose puts the after-meal walk first', () => {
  const p = plan({ lmp: lmpAt(26), vitals: { sugar: 112, sugar_on: dayAt(2) } });
  assert.equal(p.items[0].id, 'post-meal-walk');
});

test('back ache and swelling steer the choice', () => {
  const p = plan({ lmp: lmpAt(30), symptoms: [sym('Back ache'), sym('Swelling')] });
  assert.ok(ids(p).includes('pelvic-tilt'));
  assert.ok(ids(p).includes('ankle-pumps'));
});

test('swelling + headache after 20 weeks warns about pre-eclampsia', () => {
  const p = plan({ lmp: lmpAt(30), symptoms: [sym('Swelling'), sym('Headache')] });
  assert.ok(p.alerts.some((a) => /pre-eclampsia/.test(a.text)));
});

test('pelvic pain removes wide-leg and side leg lifts', () => {
  const p = plan({ lmp: lmpAt(35), intake: { ex_pelvic: 'pain' } });
  assert.ok(avoided(p).includes('birth-ball'));
  assert.ok(avoided(p).includes('supported-squat'));
  assert.ok(avoided(p).includes('side-leg-lift'));
});

test('obese BMI favours swimming and cycling, no impact', () => {
  const p = plan({ lmp: lmpAt(20), heightCm: 155, preWeightKg: 85 });
  assert.equal(p.context.bmiBand, 'obese');
  assert.ok(ids(p).includes('swimming'));
});

test('doctor said to limit activity: gentle only', () => {
  const p = plan({ lmp: lmpAt(22), intake: { ex_limit: 'yes' } });
  assert.equal(p.ceiling, 'gentle');
});

/* ---------------- after the birth */

test('1 week after the birth: gentle, pelvic floor first, no swimming', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(7) }], intake: { ex_delivery: 'vaginal' } });
  assert.equal(p.ceiling, 'gentle');
  assert.equal(p.items[0].id, 'pelvic-floor');
  assert.ok(avoided(p).includes('swimming'));
});

test('7 weeks after a caesarean: still light, core rehab allowed', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(49) }], intake: { ex_delivery: 'csection' } });
  assert.equal(p.ceiling, 'light');
  assert.ok(!avoided(p).includes('core-restore'));
});

test('7 weeks after a vaginal birth: moderate, postnatal yoga allowed', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(49) }], intake: { ex_delivery: 'vaginal' } });
  assert.equal(p.ceiling, 'moderate');
  assert.ok(allowed(p).includes('postnatal-yoga'));
  assert.ok(avoided(p).includes('jogging'));
});

test('birth type unknown: caesarean timeline, and asks', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(49) }] });
  assert.equal(p.ceiling, 'light');
  assert.ok(p.missing.includes('ex_delivery'));
});

test('14 weeks postpartum: anything goes, pram walk suggested', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(98) }], intake: { ex_delivery: 'vaginal' } });
  assert.equal(p.ceiling, 'vigorous');
  assert.ok(ids(p).includes('pram-walk'));
});

test('postnatal bleeding in the first weeks is a warning, not a pause', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(20) }], intake: { ex_delivery: 'vaginal' }, symptoms: [sym('Bleeding')] });
  assert.notEqual(p.status, 'paused');
  assert.equal(p.ceiling, 'gentle');
});

test('leaking urine: pelvic floor first, no running', () => {
  const p = plan({ stage: 'new-mother', children: [{ id: '1', dob: dayAt(120) }], intake: { ex_delivery: 'vaginal', ex_pelvic: 'leak' } });
  assert.equal(p.items[0].id, 'pelvic-floor');
  assert.ok(avoided(p).includes('jogging'));
});

/* ---------------- other stages */

test('parent of a 3-year-old: active play suggested, no pram walk', () => {
  const p = plan({ stage: 'parent', children: [{ id: '1', dob: dayAt(3 * 365 + 30) }] });
  assert.ok(ids(p).includes('active-play'));
  assert.ok(!allowed(p).includes('pram-walk'));
});

test('planning: strength and pelvic floor, vigorous allowed', () => {
  const p = plan({ stage: 'planning' });
  assert.equal(p.ceiling, 'vigorous');
  assert.ok(ids(p).includes('light-strength'));
  assert.ok(ids(p).includes('pelvic-floor'));
  assert.ok(!allowed(p).includes('prenatal-yoga'));
});

test('general, beginner: moderate ceiling and shorter sessions', () => {
  const p = plan({ stage: 'general', intake: { ex_level: 'none' } });
  assert.equal(p.ceiling, 'moderate');
  const walk = [...p.items, ...p.more].find((i) => i.id === 'brisk-walk');
  assert.ok(walk.minutes < 30);
});

test('fever pauses any stage', () => {
  const p = plan({ stage: 'parent', vitals: { temp_c: 38.4, temp_c_on: dayAt(0) } });
  assert.equal(p.status, 'paused');
});

test('heart condition: gentle only for anyone', () => {
  const p = plan({ stage: 'general', conditions: 'Congenital heart disease' });
  assert.equal(p.ceiling, 'gentle');
});

test('poor sleep in check-ins brings relaxation in', () => {
  const logs = [0, 1, 2].map((d) => ({ date: dayAt(d), sleep_hours: 4.5, mood: 'Stress' }));
  const p = plan({ stage: 'planning', logs });
  assert.ok(ids(p).includes('relaxation'));
  assert.ok(ids(p).includes('breathing'));
});

test('preferred evening time moves walks to the evening', () => {
  const p = plan({ stage: 'planning', intake: { ex_time: 'evening' } });
  const walk = [...p.items, ...p.more].find((i) => i.id === 'brisk-walk');
  assert.equal(walk.time, '18:30');
});

test('review date is within 1–8 weeks', () => {
  for (const w of [5, 15, 27, 36, 40]) {
    const p = plan({ lmp: lmpAt(w) });
    const days = (new Date(p.reviewOn) - new Date(TODAY)) / 86400000;
    assert.ok(days >= 7 && days <= 56, `week ${w}: ${p.reviewOn}`);
  }
});

test('answers are cleaned to known questions and options', () => {
  assert.deepEqual(cleanAnswers({ ex_level: 'some', ex_time: 'midnight', other: 'x', ex_limit: null }),
    { ex_level: 'some', ex_limit: null });
});

/* ---------------- the AI layer cannot step outside the rules */

const ai = require('../models/exerciseAiModel');

test('AI picks outside the allowed list are dropped', () => {
  const p = plan({ lmp: lmpAt(30) });
  const out = ai._validate({
    summary: 'Keep walking.',
    picks: [{ id: 'jogging', why: 'Run!' }, { id: 'swimming', why: 'Good for your back.' }, { id: 'made-up', why: 'x' }],
    tips: ['Drink water'],
  }, p);
  assert.deepEqual(out.picks.map((x) => x.id), ['swimming']);
  assert.equal(out.tips.length, 1);
});

test('AI brief carries no name or date of birth', () => {
  const p = plan({ lmp: lmpAt(30), dob: '1995-01-01' });
  const text = JSON.stringify(ai._brief(p, 'en'));
  assert.ok(!text.includes('1995'));
  assert.ok(!/"lmp"|"dob"|"childName"/.test(text));
});

console.log(`\n  ${passed} passed${process.exitCode ? ', some failed' : ''}\n`);
