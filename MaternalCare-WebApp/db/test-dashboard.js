/**
 * What her own screens say: the score, the kick count, the suggestion panels,
 * the check-in form, the kind notes and the widget.
 *
 *   npm run dashboard:test
 *
 * The screens are TypeScript, so they are bundled in memory first with the
 * esbuild that Vite already brings. No database, no browser.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { check, section, done } = require('./test-clinical-rules');
const clinical = require('../clinical/index.mjs');

const FRONT = path.join(__dirname, '..', 'frontend');
const esbuild = require(path.join(FRONT, 'node_modules', 'esbuild'));

const built = esbuild.buildSync({
  stdin: {
    contents: `
      export * from '@/lib/health';
      export * from '@/lib/insights';
      export { notesFor } from '@/lib/appreciation';
      export { buildNotes } from '@/lib/notifications';
      export { personFrom, newestVitals } from '@/lib/person';
      export * from '@/lib/checkin';
      export { stillShown, putAway } from '@/lib/putAway';
      export { buildItems, readingsDone } from '@/lib/panels';
      export { buildSnapshot } from '@/lib/widget';
      export { digits, toNumber } from '@/components/ui/NumberField';
      export { alertsFor } from '@/lib/doctorAlerts';
      export { nextVisit } from '@/components/mother/StageHero';
      export { dayNoteFor } from '@/lib/greeting';
      export { pick } from '@/data/sweetMessages';
      export { readingFor } from '@/data/reading';
      export { stepsFor, normalizeStage, problemsIn, FOCUS_FOR_STAGE } from '@/data/onboarding';
      export { signupIn } from '@/i18n/signup';
      export { TERMS_SECTIONS, TERMS_WORDS, sectionsFor } from '@/data/terms';
      export { TERMS_BN } from '@/data/termsBn';
      export { shownNames, isPrivate, hear } from '@/data/symptoms';
      export { childUrgent } from '@/data/childSymptoms';
      export { inEnglish, interpolate, savedName } from '@/i18n/translate';
      export { momentFor, workLines } from '@/components/stage/moments';
      export { en } from '@/i18n/en';
      export { bn } from '@/i18n/bn';`,
    resolveDir: FRONT, loader: 'ts',
  },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent',
  alias: { '@': path.join(FRONT, 'src'), '@clinical': path.join(__dirname, '..', 'clinical', 'index.mjs') },
  define: { 'import.meta.env': '{}' },
  loader: { '.png': 'empty', '.jpg': 'empty', '.webp': 'empty', '.svg': 'empty', '.css': 'empty' },
});
const m = new Module(path.join(FRONT, 'dashboard-under-test.cjs'));
m.paths = Module._nodeModulePaths(FRONT);
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
m._compile(built.outputFiles[0].text, m.id);
const ui = m.exports;
/** these checks read the English */
const T = ui.inEnglish;

let n = 0;
const S = (name, intensity = 'mid', daysPresent = 1) => ({ id: `s${n += 1}`, name, intensity, daysPresent, confirmedToday: true });
const today = ui.todayISO();
const PREG = (week, extra = {}) => ({ stage: 'pregnant', week, ageYears: 27, ...extra });
/** the page's own order of work: judge the whole record, then build the score */
const score = ({ ctx = PREG(30), symptoms = [], water = 2, kicks = 14, moodName = 'Happy', sleepAvg = 8 }) => {
  const care = clinical.assessPerson({ ...ctx, symptoms, kicksToday: kicks, vitals: { systolic: 115, diastolic: 75, systolic_on: today, ...ctx.vitals } });
  return { ...ui.buildReport({ water, kicks, moodName, symptoms, sleepAvg, week: ctx.week ?? null, ctx, urgent: care.urgency, t: T, lang: 'en' }), care };
};
const textOf = (p) => JSON.stringify(p);

section('the score');
let r = score({ symptoms: [S('Heavy bleeding', 'severe')] });
check('heavy bleeding on a good day is not "Doing well" (it was 84)', r.score <= 20 && r.band.tone === 'danger', [r.score, r.band]);
r = score({ symptoms: [S('Reduced movement')] });
check('reduced movement is not "Thriving" (it was 95)', r.score <= 45 && r.band.tone === 'danger', [r.score, r.band]);
r = score({ kicks: 0 });
check('no movement at week 30 is an emergency', r.score <= 20 && r.care.urgency === 'emergency', [r.score, r.care.urgency]);
r = score({ ctx: PREG(10), kicks: 0 });
check('no kicks at week 10 costs nothing', r.score >= 85 && r.care.urgency === 'none' && !r.factors.some((f) => /movement/i.test(f.label)), [r.score, r.factors]);
r = score({ ctx: PREG(30, { vitals: { systolic: 170, diastolic: 115, systolic_on: today, diastolic_on: today } }) });
check('170/115 caps the score', r.score <= 20 && r.band.tone === 'danger', [r.score, r.band]);
r = score({ water: null, kicks: null, moodName: null, sleepAvg: undefined });
check('nothing logged is no score, not a good one', r.score === null, r.score);
r = score({ water: null, kicks: null, moodName: 'Sad', sleepAvg: null });
check('only what was logged is counted', r.factors.filter((f) => f.value === 'Not logged').length === 3 && r.score !== null, r.factors);
for (const sign of clinical.allSigns('mother')) {
  for (const ctx of [PREG(9), PREG(22), PREG(34), { stage: 'new-mother', postpartumDays: 6 }, { stage: 'loss' }, { stage: 'planning' }, { stage: 'parent' }]) {
    const x = score({ ctx, symptoms: [S(sign.label, 'severe')], kicks: ctx.week >= 24 ? 12 : null });
    if (!clinical.atLeast(x.care.urgency, 'today')) continue;
    const ok = x.score <= clinical.SCORE_CAP[x.care.urgency] && x.band.tone === 'danger';
    if (!ok) check(`${sign.label}, severe, ${ctx.stage} ${ctx.week ?? ''}: the score agrees with the red card`, false, [x.score, x.band]);
  }
}
check('no urgent symptom at any stage leaves a comfortable score', true);

section('kicks');
check('week 12: told there is nothing to count yet', /no need to count/i.test(ui.kickStatus(0, 12, T).text) && ui.kickStatus(0, 12, T).tone !== 'danger', ui.kickStatus(0, 12, T));
check('week 30, none: go now, no "wait two hours"', ui.kickStatus(0, 30, T).tone === 'danger' && !/2 hours|two hours/i.test(ui.kickStatus(0, 30, T).text), ui.kickStatus(0, 30, T));
check('week 30, not counted: no alarm', ui.kickStatus(null, 30, T).tone === 'info');
check('week 30, plenty: still says a change matters more', /change/i.test(ui.kickStatus(20, 30, T).text));

section('the check-in form');
const keys = (list) => list.map((x) => x.key);
check('no kick row before week 16', !keys(ui.metricsFor(true, 10)).includes('kicks') && keys(ui.metricsFor(true, 20)).includes('kicks'));
check('no kick row without a pregnancy', !keys(ui.metricsFor(false)).includes('kicks'));
check('nobody is asked for the baby’s heartbeat', ![...ui.METRICS, ...ui.metricsFor(true, 38)].some((x) => /fetal/i.test(x.key)));
for (const x of ui.METRICS.filter((q) => q.store === 'vitals')) {
  const range = clinical.ACCEPT[{ weightKg: 'weight_kg', tempC: 'temp_c', heartBpm: 'heart_bpm' }[x.key] ?? x.key];
  check(`${x.label}: the form takes what the server takes`, x.min === range.min && x.max === range.max, [x.min, x.max, range]);
}
const st = ui.checkInStatus({ date: today, mood: 'Calm', sleepHours: 7, waterLitres: 1 }, [], [{ date: today, weightKg: 60, systolic: 110, diastolic: 70, sugar: 90, tempC: 36.7, fetalBpm: null, heartBpm: null }], ui.metricsFor(false),
  clinical.dueFrom(clinical.cadenceFor({ stage: 'planning' }), { mood: today, sleep: today, water: today, weight: today, bp: today }, today));
check('a woman who is not pregnant can finish it', st.done === st.total && st.total === 6, st);
check('typed numbers: Bangla digits, commas, half-typed', ui.toNumber('৩৮.৫') === 38.5 && ui.toNumber('38,5') === 38.5 && ui.digits('36.') === '36.' && ui.toNumber('') === undefined && ui.toNumber('.') === undefined);

section('how often each reading is asked for');
const back = (n) => clinical.dayAfter(today, -n);
const every = (person, child) => Object.fromEntries(clinical.cadenceFor(person, child).map((c) => [c.key, c.every]));
check('planning: pressure and weight every two weeks, no kicks, no feeds', JSON.stringify(every({ stage: 'planning' })) === '{"bp":14,"weight":14,"water":1,"sleep":1,"mood":1}', every({ stage: 'planning' }));
check('pregnant: pressure weekly, then every 3 days from week 20', every(PREG(12)).bp === 7 && every(PREG(24)).bp === 3 && every(PREG(24)).weight === 7);
check('movements are asked for from week 28 and not before', !every(PREG(27)).kicks && every(PREG(28)).kicks === 1);
check('high blood pressure: every day', every(PREG(12, { conditions: 'Hypertension' })).bp === 1 && every(PREG(30, { vitals: { systolic: 150, diastolic: 95, systolic_on: today, diastolic_on: today } })).bp === 1);
check('sugar only of a woman with a meter: daily with diabetes', !('sugar' in every(PREG(30))) && every(PREG(30, { conditions: 'Gestational diabetes' })).sugar === 1 && every(PREG(30, { vitals: { sugar: 88, sugar_on: today } })).sugar === 14);
check('new mother: pressure every 3 days for six weeks', every({ stage: 'new-mother', postpartumDays: 10 }).bp === 3 && every({ stage: 'new-mother', postpartumDays: 90 }).bp === 14);
check('feeds and nappies: a young baby yes, a toddler no', every({ stage: 'new-mother' }, { childMonths: 2 }).feeds === 1 && !every({ stage: 'parent' }, { childMonths: 30 }).feeds && !every({ stage: 'planning' }, { childMonths: 2 }).feeds);
check('after a loss nothing is asked', clinical.cadenceFor({ stage: 'loss' }).length === 0);
// a reading still counts in the rules on the day it is asked for again
check('no reading runs out before it is asked for again', [PREG(8), PREG(30), { stage: 'planning' }, { stage: 'parent' }].every((c) => every(c).bp <= clinical.FRESH.bp.keep && every(PREG(24)).bp <= clinical.FRESH.bp.acute));

const plan24 = clinical.cadenceFor(PREG(24));
const had = { bp: back(1), weight: back(7), water: today, sleep: today, mood: back(1) };
const dueList = clinical.dueFrom(plan24, had, today);
const words = (due, lang = 'en') => ui.buildNotes({ sosActive: false, vitalAlerts: [], reminders: [], pendingSymptoms: [], due }, T, lang);
let notes = words(dueList);
check('the bell: a week without a weight, and the daily one left', notes.length === 2 && /been a week since you updated your weight/.test(notes[0].title) && /once a week/.test(notes[0].body) && /every day/.test(notes[1].title) && /mood/.test(notes[1].body), notes);
check('in Bangla too', words(dueList, 'bn').every((x) => !/[A-Za-z]/.test(x.title + x.body)), words(dueList, 'bn'));
let away = ui.putAway({}, notes[0].puts, today);
check('pressing one puts it away for a week, and leaves the other', words(ui.stillShown(dueList, away, today)).length === 1 && ui.stillShown(dueList, away, clinical.dayAfter(today, 7)).some((d) => d.key === 'weight' && d.due));
away = ui.putAway(away, notes[1].puts, today);
check('a daily one is back tomorrow', words(ui.stillShown(dueList, away, today)).length === 0 && ui.stillShown(dueList, away, clinical.dayAfter(today, 1)).some((d) => d.key === 'mood'));
check('logging it clears it', !words(clinical.dueFrom(plan24, { ...had, weight: today }, today)).some((x) => /weight/.test(x.title)));
const told = [0, 1, 2, 3, 6, 7, 8, 14].filter((k) => clinical.remindOn(plan24, { ...had, weight: back(7) }, clinical.dayAfter(today, k)).some((d) => d.key === 'weight'));
check('a message about her weight comes once a week, not every day', told.join() === '0,7,14', told);
check('a quiet week ends the daily ones, two months end them all', !clinical.remindOn(plan24, { mood: back(8) }, today).some((d) => d.every === 1) && clinical.remindOn(plan24, { mood: back(61) }, today).length === 0);
const read = ui.rhythmFor({ person: PREG(24), today: { date: today, mood: 'Calm' }, logHistory: [{ date: back(1), sleepHours: 7 }], readings: [{ date: back(9), weightKg: 60 }, { date: back(2), systolic: 110, diastolic: 70 }] });
check('read from what the page holds', read.last.weight === back(9) && read.last.bp === back(2) && read.due.filter((d) => d.due).map((d) => d.key).join() === 'weight,water,sleep', read.due);

const noon = new Date(`${today}T12:00:00`);
const all = { water: true, mood: true, readings: true, week: true };
const panel = (rhythm, lang = 'en') => ui.buildItems({ userId: '1', lang, reminders: [], pregnancy: null, rhythm }, all, noon).filter((x) => x.kind === 'readings');
let items = panel({ cadence: plan24, last: had });
check('the phone: one panel an evening at most, at seven, with the weight in today’s', new Set(items.map((x) => x.at)).size === items.length && items.every((x) => new Date(x.at).getHours() === 19) && /weight/.test(items[0].title), items.map((x) => [new Date(x.at).toISOString(), x.title]));
check('water and mood are left to their own panels', items.every((x) => !/water|mood/.test(x.title + x.sub)), items.map((x) => x.sub));
check('before her record is read: the weekly one as before', panel(undefined).length === 1 && panel(undefined)[0].repeat === 'weekly');
check('all logged: tonight’s is skipped', ui.readingsDone(clinical.dueFrom(plan24, { ...had, weight: today }, today)) && !ui.readingsDone(dueList));

const shot = (kind, due) => ui.buildSnapshot({ name: 'A', stage: 'pregnant', pregnancy: null, reminders: [], due, note: { id: 'x', kind, emoji: '🌤', title: 'Note', text: 'N', icon: 'sun' } });
check('the widget says what is due, after a milestone or a warning', /weight/.test(shot('everyday', dueList).highlight.title) && shot('milestone', dueList).highlight.title === 'Note' && /weight/.test(shot('milestone', dueList).messages[0].text));
check('and nothing when nothing is due', shot('everyday', []).highlight.title === 'Note' && !/Good to update/.test(textOf(shot('everyday', []).messages)));

section('her record, as the rules read it');
const vit = ui.newestVitals([
  { date: '2026-01-01', systolic: 170, diastolic: 115, weightKg: null, sugar: null, tempC: null, fetalBpm: null, heartBpm: null },
  { date: '2026-01-02', systolic: null, diastolic: null, weightKg: 61, sugar: null, tempC: null, fetalBpm: null, heartBpm: null },
]);
check('a later weight does not hide a dangerous blood pressure', vit.systolic === 170 && vit.systolic_on === '2026-01-01', vit);
const p = ui.personFrom({
  stage: 'pregnant', details: { age: 30, bloodGroup: 'O-', conditions: '', history: [{ id: 'complications', label: '', value: 'Pre-eclampsia, Stillbirth', tone: 'warn' }, { id: 'multiples', label: '', value: 'Twins', tone: 'info' }] },
  pregnancy: { week: 30 }, child: null, readings: [], kicksToday: 0,
});
check('history reaches the rules', p.history.hadPreeclampsia && p.history.hadStillbirth && p.history.multiples === 'twins' && p.kicksToday === 0, p);

section('the suggestion panels, for everyone');
const CHILD = (ageMonths) => ({ ageMonths, ageWeeks: Math.round(ageMonths * 4.3), agePretty: '', name: 'Zzbaby', gender: 'female', dob: '2026-01-01', feeding: 'breastfeeding', delivery: 'c-section' });
const base = { t: T, lang: 'en', water: 1.2, kicks: 12, moodName: 'Calm', symptoms: [], childSymptoms: [], sleepAvg: 7, child: null, childToday: {}, age: 27, conditions: '', history: [], vitalAlerts: [], weightGain: null, weekNote: null };
const people = [];
for (let week = 3; week <= 42; week += 1) people.push({ stage: 'pregnant', week });
people.push({ stage: 'pregnant', week: null });
for (const a of [0, 1, 3, 6, 11]) people.push({ stage: 'new-mother', week: null, child: CHILD(a) });
for (const a of [13, 24, 40, 60]) people.push({ stage: 'parent', week: null, child: CHILD(a) });
people.push({ stage: 'new-mother', week: null }, { stage: 'parent', week: null }, { stage: 'planning', week: null }, { stage: 'loss', week: null }, { stage: 'general', week: null });
const empty = { water: null, kicks: null, moodName: null, sleepAvg: undefined };
for (const who of people) {
  for (const logged of [{}, empty, { moodName: 'Sad', water: 0.2, kicks: 0, sleepAvg: 4 }]) {
    const name = `${who.stage} ${who.week ?? who.child?.ageMonths ?? ''} ${logged === empty ? 'nothing logged' : logged.moodName ?? 'good day'}`;
    let out;
    try { out = ui.buildPanels({ ...base, ...who, ...logged }); } catch (err) { check(name, false, err.message); continue; }
    const t = textOf(out);
    if (/undefined|NaN|null L|null h/.test(t)) check(`${name}: no holes in the text`, false, t.match(/.{40}(undefined|NaN|null L|null h).{20}/)?.[0]);
    if (!out.you?.items?.length) check(`${name}: something to read`, false, out);
    if (who.stage !== 'pregnant' && /\bkicks?\b|trimester/i.test(t)) check(`${name}: nothing about a pregnancy`, false, t.match(/.{30}(kick|trimester).{20}/i)?.[0]);
    if (who.stage === 'loss' && /\b(your|the) baby\b|newborn|breastfeed/i.test(t)) check(`${name}: nothing about a baby`, false, t.match(/.{30}(baby|newborn|breastfeed).{20}/i)?.[0]);
    if (who.week && who.week < 16 && /movements? today|felt no/i.test(t)) check(`${name}: no kick advice this early`, false, t.match(/.{30}movement.{30}/i)?.[0]);
  }
}
check(`${people.length} people, three kinds of day each`, true);
const early = textOf(ui.buildPanels({ ...base, stage: 'pregnant', week: 8 }));
check('week 8: heavy bleeding means hospital now, not "call the same day"', /hospital now[^"]*","detail":"[^"]*(heavy bleeding)/i.test(early), early.match(/.{60}heavy bleeding.{60}/i)?.[0]);
const born = textOf(ui.buildPanels({ ...base, stage: 'new-mother', week: null, child: CHILD(0) }));
check('after a birth: soaking a pad means hospital now', /hospital now[^"]*soaking a pad/i.test(born), born.match(/.{60}soaking.{60}/i)?.[0]);
const feverBaby = textOf(ui.buildPanels({ ...base, stage: 'new-mother', week: null, child: CHILD(1), childSymptoms: [S('Fever')] }));
check('a one-month-old with a fever: hospital now', /fever: go to hospital now/i.test(feverBaby), feverBaby.match(/.{30}fever.{60}/i)?.[0]);

const bornAgo = (d) => T(ui.nextVisit(new Date(Date.now() - d * 86400000).toLocaleDateString('en-CA')));
check('a newborn is never told no vaccine is due', JSON.stringify([2, 30, 60, 90, 200, 400, 900].map(bornAgo)) === JSON.stringify(['BCG now', 'At 6 weeks', 'At 10 weeks', 'At 14 weeks', 'MR at 9 months', 'MR at 15 months', 'Check card']), [2, 30, 60, 90, 200, 400, 900].map(bornAgo));
const pat = (o) => ({ id: '1', name: 'Zz One', week: 30, risk: 'low', urgency: 'none', bp: null, flags: [], concerns: [], conditions: [], ...o });
const crisis = pat({ id: '9', risk: 'high', urgency: 'emergency', urgencyLabel: 'Go to hospital now', bp: { sys: 165, dia: 112 }, flags: ['BP 165/112', 'Sugar 104', 'Back ache · day 5'],
  concerns: [{ title: 'BP 165/112', urgency: 'emergency', when: 'today' }, { title: 'Sugar 104', urgency: 'soon', when: '3 days ago' }] });
const seen = ui.alertsFor([pat({ flags: ['Itching'], concerns: [{ title: 'Itching', urgency: 'soon', when: 'today' }] }), crisis]);
check('one emergency is one urgent line, and it comes first', seen[0].severity === 'emergency' && seen.filter((a) => a.severity !== 'watch').length === 1 && seen[0].ago === 'today', seen);
check('mild findings beside it stay listed, as able to wait', seen.some((a) => a.title === 'Sugar 104' && a.severity === 'watch' && a.ago === '3 days ago') && seen.some((a) => /Back ache/.test(a.title)), seen);
check('an alert opens the right woman, by number and not by name', seen[0].patientId === '9');
check('a quiet list has no alerts', ui.alertsFor([pat({})]).length === 0);
const care = (week, bg) => ui.buildForecast(week, 'March 14', bg, T);
const titles = (week, bg) => care(week, bg).milestones.map((x) => `${x.title}|${x.status}`).join(' ; ');
check('coming up: something at every week', Array.from({ length: 40 }, (_, k) => k + 3).every((w) => care(w).milestones.length > 0));
check('glucose test: due at 26, late at 30, gone at 36', /Glucose screening\|due/.test(titles(26)) && /not had this yet/.test(care(30).milestones.find((x) => /Glucose/.test(x.title)).detail) && !/Glucose/.test(titles(36)), [titles(26), titles(30), titles(36)]);
check('anti-D: not for a positive blood group, plain for a negative one', !/Anti-D/.test(titles(28, 'O+')) && /Anti-D injection\|due/.test(titles(28, 'B−')) && /if your blood group is negative/.test(titles(28, '')), [titles(28, 'O+'), titles(28, 'B−')]);
check('a trimester she is in is not "this week" for months', care(34).predictions[1].value === 'since week 28' && care(39).predictions[2].value === 'since week 37', care(34).predictions);
const listed = (conditions) => textOf(ui.buildPanels({ ...base, stage: 'pregnant', week: 20, conditions })).match(/You listed: ([^.]*)/)?.[1];
check('a first pregnancy is not called a condition', listed('First pregnancy') === undefined && listed('First pregnancy, Asthma') === 'Asthma', listed('First pregnancy, Asthma'));
check('a private condition is not named on the open page', listed('HIV positive, Asthma') === 'Asthma' && listed('Depression') === undefined, [listed('HIV positive, Asthma'), listed('Depression')]);

section('after a loss');
const lossNotes = ui.notesFor({ name: 'A B', lang: 'en', week: null, vitalAlerts: [], symptoms: [], person: { stage: 'loss' } });
check('the note of the day is one of the quiet ones', lossNotes.every((x) => /^loss/.test(x.id)), lossNotes);
check('the widget has messages, and none are the cheerful ones', ui.pick('loss', null).length >= 3 && !/baby|trying|laugh/i.test(textOf(ui.pick('loss', null))), ui.pick('loss', null));
check('reading is about her', ui.readingFor('loss', null).items.length >= 2 && !/\byour baby\b|newborn/i.test(textOf(ui.readingFor('loss', null))));
check('the questions ask nothing about the baby', !/baby|child|birth weight/i.test(textOf(ui.stepsFor(ui.normalizeStage('loss')))));

const rhTip = (bloodGroup) => /anti-D/.test(textOf(ui.buildPanels({ ...base, stage: 'loss', week: null, bloodGroup }).goodToKnow ?? ui.buildPanels({ ...base, stage: 'loss', week: null, bloodGroup })));
check('anti-D: said to a negative or unknown blood group, not to a positive one', rhTip('O−') && rhTip('AB-') && rhTip('Not sure') && rhTip('') && !rhTip('O+') && !rhTip('AB+'), ['O−', 'AB-', 'Not sure', '', 'O+', 'AB+'].map(rhTip));
const at = (h) => new Date(2026, 5, 1, h);
check('the line under the greeting claims nothing about her', [6, 12, 15, 20, 23].every((h) => !/calm|looks|side/i.test(ui.dayNoteFor(at(h)))) && /side/.test(ui.dayNoteFor(at(23), 30)) && !/side/.test(ui.dayNoteFor(at(23), 12)));

section('private things stay private');
const secrets = [S('Thoughts of harming myself'), S('Someone is hurting me'), S('Headache')];
check('named only inside the folded card', JSON.stringify(ui.shownNames(secrets)) === JSON.stringify(['Headache']), ui.shownNames(secrets));
const bell = textOf(ui.buildNotes({ sosActive: false, vitalAlerts: [], reminders: [], due: [], pendingSymptoms: secrets.map((s) => ({ ...s, confirmedToday: false })) }, T));
check('the bell counts them without naming them', !/harming|hurting/i.test(bell) && /2 more/.test(bell), bell);
const urgentNote = ui.notesFor({ name: 'A', lang: 'en', week: 30, vitalAlerts: [], symptoms: [secrets[0]], person: PREG(30) });
check('and the home-screen note does not say what it is', !/harm|suicid/i.test(textOf(urgentNote)), urgentNote[0]);
check('nor does it open with a milestone', urgentNote[0].tone === 'urgent', urgentNote[0]);

section('two languages');
const only = (a, b) => Object.keys(a).filter((k) => !(k in b));
check('every line exists in both', !only(ui.en, ui.bn).length && !only(ui.bn, ui.en).length, [only(ui.en, ui.bn), only(ui.bn, ui.en)]);

// the sign-up questions keep their English as the answer, and show her the Bangla
const asked = Object.keys(ui.FOCUS_FOR_STAGE).flatMap((stage) => ui.stepsFor(stage).flatMap((step) => {
  const wrongs = [{}, { height_cm: '5', weight_kg: '5' }];
  for (const v of ['2999-01-01', '1900-01-01', new Date(Date.now() - 86400000).toLocaleDateString('en-CA'), 'x', '-1', '999']) {
    wrongs.push(Object.fromEntries(step.fields.map((f) => [f.id, v])));
  }
  return [step.title, step.subtitle,
    ...step.fields.flatMap((f) => [f.label, f.placeholder, f.none, ...(f.options ?? [])]),
    ...wrongs.flatMap((a) => Object.values(ui.problemsIn(step, a, stage)))];
}));
// a blood group is written the same way in both
const unsaid = [...new Set(asked)].filter((l) => l && !/^(A|B|O|AB)[+−]$/.test(l) && !/[\u0980-\u09FF]/.test(ui.signupIn('bn', l)));
check('every sign-up question, answer and problem has Bangla', !unsaid.length, unsaid);
check('and in English they are untouched', asked.every((l) => !l || ui.signupIn('en', l) === l));

const holes = (line) => new Set(line.match(/\{\w+\}/g) ?? []);
const invented = Object.keys(ui.en).filter((k) => [...holes(ui.bn[k] ?? '')].some((h) => !holes(ui.en[k]).has(h)));
check('the Bangla leaves no hole that nothing fills', !invented.length, invented);

// the agreement: what somebody agrees to must say the same in both languages
const agreed = ui.TERMS_SECTIONS;
const ids = agreed.map((s) => s.id);
check('the agreement: every section has its Bangla, and there is no other', new Set(ids).size === ids.length
  && ids.every((id) => ui.TERMS_BN[id]) && Object.keys(ui.TERMS_BN).every((id) => ids.includes(id)),
[ids.filter((id) => !ui.TERMS_BN[id]), Object.keys(ui.TERMS_BN).filter((id) => !ids.includes(id))]);
const numbersIn = (text) => text.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).match(/\d+/g)?.sort().join(' ') ?? '';
const unlike = agreed.flatMap((s) => s.body.map((p, i) => [s.id, i, p, ui.TERMS_BN[s.id]?.body[i] ?? '']))
  .filter(([, , en, bn]) => !/[\u0980-\u09FF]/.test(bn) || numbersIn(en) !== numbersIn(bn));
check('the agreement: the same paragraphs, with the same numbers in them', !unlike.length
  && agreed.every((s) => s.body.length === ui.TERMS_BN[s.id]?.body.length), unlike.map((u) => [u[0], u[1], numbersIn(u[2]), numbersIn(u[3])]));
const reads = (who) => ['terms', 'privacy'].flatMap((part) => ui.sectionsFor(part, who));
check('the agreement: a mother reads hers, a doctor theirs, and some of it is the same',
  reads('mother').every((s) => s.who !== 'doctor') && reads('doctor').every((s) => s.who !== 'mother')
  && reads('doctor').filter((s) => s.who).length >= 10 && reads('doctor').some((s) => !s.who)
  && new Set([...reads('mother'), ...reads('doctor')].map((s) => s.id)).size === ids.length);
check('the agreement: both begin with what the app is, and end with the rights', ['mother', 'doctor'].every((who) => /what-this-is$/.test(reads(who)[0].id) && /rights$/.test(reads(who).at(-1).id)));
check('the agreement: the words around it are in both', !only(ui.TERMS_WORDS.en, ui.TERMS_WORDS.bn).length && !only(ui.TERMS_WORDS.bn, ui.TERMS_WORDS.en).length
  && Object.keys(ui.TERMS_WORDS.en).every((k) => String(holes(ui.TERMS_WORDS.en[k]).size) === String(holes(ui.TERMS_WORDS.bn[k]).size)));

section('from stage to stage');
const inBangla = (key, vars) => ui.interpolate(ui.bn[key], vars);
// what models/stageModel.js may answer when it refuses a change is shown to her as it is
const refusals = fs.readFileSync(path.join(__dirname, '..', 'models', 'stageModel.js'), 'utf8').split('\n')
  .filter((l) => l.includes('refuse(')).flatMap((l) => [...l.matchAll(/'([A-Z][a-z][^']* [^']*)'/g)].map((q) => q[1]));
const unread = refusals.filter((l) => !/[\u0980-\u09FF]/.test(ui.savedName(inBangla, l)));
check('every refusal has Bangla', refusals.length > 12 && !unread.length, unread.length ? unread : refusals.length);

const STAGE_NAMES = ['planning', 'pregnant', 'new-mother', 'parent', 'loss'];
const moments = STAGE_NAMES.flatMap((from) => STAGE_NAMES.filter((to) => to !== from)
  .flatMap((to) => [false, true].map((had) => ({ from, to, had, keys: ui.momentFor({ from, to }, had) }))));
check('every change has its own words in both languages', moments.every(({ keys }) => keys.every((k) => ui.en[k] && ui.bn[k])),
  moments.filter(({ keys }) => keys.some((k) => !ui.en[k] || !ui.bn[k])));
check('the five stages do not share words', new Set(STAGE_NAMES.map((to) => ui.momentFor({ from: 'general', to }, false)[0])).size === 5);
check('a pregnancy after a loss is not greeted like a first one',
  ui.momentFor({ from: 'loss', to: 'pregnant' }, false)[0] !== ui.momentFor({ from: 'planning', to: 'pregnant' }, false)[0]);
const none = ui.workLines({ to: 'pregnant', carried: { readings: 0, days: 0, files: 0 } }, T, 'en-GB');
check('nothing is said to be carried over when there is nothing', !/\d/.test(none.join(' ')) && none.length === 3, none);

done();
