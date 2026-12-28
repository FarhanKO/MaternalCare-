/**
 * Rule tests for the vaccine plan — no database needed.
 *
 *   npm run vaccines:test
 *
 * Each case is a real kind of user the old stage-only list got wrong.
 */
// the models open a pool when they load; nothing here asks it anything
process.env.DATABASE_URL ||= 'postgres://nobody@127.0.0.1:1/none';
const assert = require('node:assert/strict');
const { evaluate, cleanAnswers } = require('../models/vaccinePlanModel');

const TODAY = '2026-12-11';
/** A local calendar day `days` before TODAY — never through UTC, which shifts it east of Greenwich. */
const dobAt = (days) => {
  const d = new Date(`${TODAY}T00:00:00`);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lmpAt = (weeks) => dobAt(weeks * 7);
const plan = (over) => evaluate({ today: TODAY, stage: 'pregnant', answers: {}, records: [], children: [], ...over });
const find = (items, id) => items.find((i) => i.id === id);
const rec = (subject, name, doneDaysAgo, extra = {}) => ({
  subject, name, status: 'done', completed_on: dobAt(doneDaysAgo), due_date: dobAt(doneDaysAgo), ...extra,
});

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`  ✓ ${name}`); } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`); process.exitCode = 1;
  }
};

console.log('\n  Vaccine plan rules\n');

test('week 8: Tdap is upcoming, not due', () => {
  const p = plan({ lmp: lmpAt(8) });
  assert.equal(find(p.mother, 'tdap').status, 'upcoming');
  assert.equal(p.context.pregnancyWeek, 8);
});

test('week 30: Tdap is due', () => {
  assert.equal(find(plan({ lmp: lmpAt(30) }).mother, 'tdap').status, 'due');
});

test('week 38: Tdap still due, flagged late', () => {
  const t = find(plan({ lmp: lmpAt(38) }).mother, 'tdap');
  assert.equal(t.status, 'due');
  assert.match(t.reason, /ideal window/);
});

test('Tdap given this pregnancy is done; from an earlier pregnancy is not', () => {
  assert.equal(find(plan({ lmp: lmpAt(32), records: [rec('mother', 'Tdap booster', 7)] }).mother, 'tdap').status, 'done');
  assert.equal(find(plan({ lmp: lmpAt(32), records: [rec('mother', 'Tdap booster', 600)] }).mother, 'tdap').status, 'due');
});

test('pregnant with no LMP: asks for it', () => {
  const p = plan({});
  assert.equal(find(p.mother, 'tdap').status, 'needs-info');
  assert.ok(p.missing.includes('pregnancy'));
});

test('TT: no prior doses → two this pregnancy; one given → second four weeks later', () => {
  const none = find(plan({ lmp: lmpAt(12), answers: { vx_tt_doses: '0' } }).mother, 'tt');
  assert.equal(none.doses.filter((d) => d.state !== 'done').length, 2);
  const one = find(plan({ lmp: lmpAt(12), answers: { vx_tt_doses: '0' }, records: [rec('mother', 'Tetanus Toxoid (TT)', 10)] }).mother, 'tt');
  assert.equal(one.status, 'upcoming');
  assert.equal(one.nextDose.label, 'TT2');
});

test('TT: two before → one booster; five before → not needed', () => {
  const two = find(plan({ lmp: lmpAt(12), answers: { vx_tt_doses: '2' } }).mother, 'tt');
  assert.equal(two.doses.filter((d) => d.state !== 'done').length, 1);
  assert.equal(find(plan({ lmp: lmpAt(12), answers: { vx_tt_doses: '5' } }).mother, 'tt').status, 'not-needed');
});

test('Tdap is never counted as a tetanus dose', () => {
  const t = find(plan({ lmp: lmpAt(30), answers: { vx_tt_doses: '0' }, records: [rec('mother', 'Tdap booster', 5)] }).mother, 'tt');
  assert.equal(t.doses.filter((d) => d.state === 'done').length, 0);
});

test('MMR in pregnancy is not allowed; immune → not needed', () => {
  assert.equal(find(plan({ lmp: lmpAt(20), answers: { vx_rubella: 'no' } }).mother, 'mmr').status, 'not-allowed');
  assert.equal(find(plan({ stage: 'planning', answers: { vx_rubella: 'yes' } }).mother, 'mmr').status, 'not-needed');
  assert.equal(find(plan({ stage: 'planning', answers: { vx_rubella: 'no' } }).mother, 'mmr').status, 'due');
});

test('weakened immune system blocks live vaccines', () => {
  const p = plan({ stage: 'planning', answers: { vx_rubella: 'no', vx_chickenpox: 'no', vx_immuno: 'yes' } });
  assert.equal(find(p.mother, 'mmr').status, 'not-allowed');
  assert.equal(find(p.mother, 'varicella').status, 'not-allowed');
  assert.equal(find(p.mother, 'flu').status, 'due');
});

test('new mother has one MMR item, not two', () => {
  const p = plan({ stage: 'new-mother', answers: { vx_rubella: 'no' }, children: [{ id: 1, name: 'Zara', dob: dobAt(20) }] });
  assert.equal(p.mother.filter((i) => i.short === 'MMR').length, 1);
});

test('general stage is not treated as pregnant', () => {
  const p = plan({ stage: 'general' });
  assert.equal(find(p.mother, 'tdap'), undefined);
  assert.equal(find(p.mother, 'tt'), undefined);
});

test('no child → no child vaccines; a child of 2 years is not offered birth BCG as due', () => {
  assert.equal(plan({ stage: 'new-mother' }).children.length, 0);
  const p = plan({ stage: 'parent', children: [{ id: 2, name: 'Rafi', dob: dobAt(730) }], records: [
    rec('child', 'BCG', 728, { child_id: 2 }),
  ] });
  const kid = p.children[0];
  assert.equal(find(kid.items, 'bcg').status, 'done');
  assert.equal(find(kid.items, 'penta').status, 'overdue');
});

test('BCG missed past one year → a question for the clinic', () => {
  const kid = plan({ stage: 'parent', children: [{ id: 2, name: 'Rafi', dob: dobAt(500) }] }).children[0];
  assert.equal(find(kid.items, 'bcg').status, 'discuss');
});

test('newborn: penta upcoming at six weeks; a late first dose pushes the second', () => {
  const kid = plan({ stage: 'new-mother', children: [{ id: 3, name: 'Mim', dob: dobAt(10) }] }).children[0];
  assert.equal(find(kid.items, 'penta').status, 'upcoming');
  const late = plan({ stage: 'new-mother', children: [{ id: 3, name: 'Mim', dob: dobAt(100) }], records: [
    rec('child', 'Pentavalent', 5, { child_id: 3 }),
  ] }).children[0];
  const p = find(late.items, 'penta');
  assert.equal(p.status, 'upcoming');
  assert.equal(p.nextDose.from, dobAt(5 - 28));
});

test('"OPV + PCV" on one record counts for both', () => {
  const kid = plan({ stage: 'parent', children: [{ id: 4, name: 'A', dob: dobAt(60) }], records: [
    rec('child', 'OPV + PCV', 15, { child_id: 4 }),
  ] }).children[0];
  assert.equal(find(kid.items, 'polio').doses[0].state, 'done');
  assert.equal(find(kid.items, 'pcv').doses[0].state, 'done');
});

test('two children get two separate schedules', () => {
  const p = plan({ stage: 'parent', children: [
    { id: 5, name: 'Older', dob: dobAt(400) }, { id: 6, name: 'Baby', dob: dobAt(3) },
  ] });
  assert.equal(p.children.length, 2);
  assert.equal(p.children[0].name, 'Baby');
});

test('pregnant or planning with an older child: only her own vaccines', () => {
  for (const stage of ['pregnant', 'planning']) {
    const p = plan({ stage, children: [{ id: 5, name: 'Older', dob: dobAt(400) }] });
    assert.equal(p.children.length, 0);
    assert.equal(p.context.olderChildren, 0);
  }
});

test('said up to date but nothing recorded → unrecorded, not overdue', () => {
  const kid = plan({ stage: 'parent', answers: { child_vax: 'Yes' }, children: [{ id: 7, name: 'K', dob: dobAt(200) }] }).children[0];
  assert.equal(find(kid.items, 'penta').status, 'unrecorded');
});

test('child over five: no childhood schedule', () => {
  const p = plan({ stage: 'parent', children: [{ id: 8, name: 'Big', dob: dobAt(2200) }] });
  assert.equal(p.children.length, 0);
  assert.equal(p.context.olderChildren, 1);
});

test('typhoid: at 15 months, with MR-2; a child older when it began is a question', () => {
  const at = (days) => find(plan({ stage: 'parent', children: [{ id: 9, name: 'T', dob: dobAt(days) }] }).children[0].items, 'tcv');
  assert.equal(at(300).status, 'upcoming');
  assert.equal(at(460).status, 'due');
  assert.equal(at(1200).status, 'discuss');
});

test('the third pneumococcal dose comes at 14 weeks', () => {
  const kid = plan({ stage: 'new-mother', children: [{ id: 9, name: 'P', dob: dobAt(3) }] }).children[0];
  const { doses } = find(kid.items, 'pcv');
  assert.equal(doses[2].from, dobAt(3 - 14 * 7));
});

test('mother with hepatitis B: the baby needs a birth dose, she does not', () => {
  const p = (days) => plan({ stage: 'new-mother', conditions: 'Hepatitis B', children: [{ id: 9, name: 'H', dob: dobAt(days) }] });
  assert.equal(find(p(0).children[0].items, 'hepb0').status, 'due');
  assert.equal(find(p(4).children[0].items, 'hepb0').status, 'overdue');
  assert.equal(find(p(60).children[0].items, 'hepb0').status, 'discuss');
  assert.equal(find(p(0).mother, 'hepb').status, 'not-needed');
  const well = plan({ stage: 'new-mother', conditions: 'No hepatitis B', children: [{ id: 9, name: 'H', dob: dobAt(0) }] });
  assert.equal(find(well.children[0].items, 'hepb0'), undefined);
});

test('a girl of 11 is due HPV; a boy of 11 and a girl of 7 are not listed', () => {
  const p = (years, gender) => plan({ stage: 'parent', children: [{ id: 9, name: 'G', dob: dobAt(Math.round(years * 365.25)), gender }] }).children;
  const girl = p(11, 'female');
  assert.deepEqual(girl[0].items.map((i) => [i.id, i.status]), [['hpv', 'due']]);
  assert.equal(p(9.5, 'female')[0].items[0].status, 'upcoming');
  assert.equal(p(11, 'male').length, 0);
  assert.equal(p(7, 'female').length, 0);
});

test('HIV or a transplant on record holds live vaccines without asking her twice', () => {
  const p = plan({ stage: 'planning', conditions: 'kidney transplant 2020', answers: { vx_rubella: 'no' } });
  assert.equal(find(p.mother, 'mmr').status, 'discuss');
});

test('after a loss: catch-up for next time, no baby and no pregnancy doses', () => {
  const p = plan({ stage: 'loss', answers: { vx_rubella: 'no', vx_chickenpox: 'no' } });
  assert.equal(find(p.mother, 'mmr').status, 'due');
  assert.equal(find(p.mother, 'tdap'), undefined);
  assert.ok(!/baby|breastfe/i.test(p.mother.map((i) => i.reason).join(' ')));
});

test('clinician decisions win', () => {
  const p = plan({ lmp: lmpAt(30), decisions: [
    { vaccine_id: 'tdap', child_id: null, decision: 'postpone', until: '2027-01-05', note: 'after the scan' },
    { vaccine_id: 'hepb', child_id: null, decision: 'recommend' },
  ] });
  assert.equal(find(p.mother, 'tdap').status, 'upcoming');
  assert.equal(find(p.mother, 'tdap').clinician.decision, 'postpone');
  assert.equal(find(p.mother, 'hepb').status, 'due');
});

test('flu given in the last year is done', () => {
  assert.equal(find(plan({ stage: 'parent', records: [rec('mother', 'Influenza (seasonal)', 90)] }).mother, 'flu').status, 'done');
});

test('hep B course continues from the record', () => {
  const h = find(plan({ stage: 'planning', records: [rec('mother', 'Hepatitis B', 40)] }).mother, 'hepb');
  assert.equal(h.status, 'due');
  assert.equal(h.nextDose.label, 'Dose 2');
});

test('answers are whitelisted', () => {
  assert.deepEqual(cleanAnswers({ vx_rubella: 'yes', vx_tt_doses: '9', other: 'x', vx_hepb: null }), { vx_rubella: 'yes', vx_hepb: null });
});

console.log(`\n  ${passed} passed${process.exitCode ? ', some FAILED' : ''}\n`);
