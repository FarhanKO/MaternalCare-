/**
 * Vaccine Plan Model — the rule engine that decides what is suggested.
 *
 * This is the authority. The AI layer (vaccineAdviceModel) only explains what
 * this returns; it can never add a vaccine, remove one or move a date. A
 * clinician's decision (vaccine_decisions) is the one thing allowed to
 * overrule a rule, and it is applied last so it always wins.
 *
 * What used to decide the list was life stage alone, on the client. A woman
 * at week 6 was shown Tdap as if it were due; a two-year-old was offered a
 * birth dose of BCG; doses already on the record were ignored. Every input
 * below is here because a real user was given a wrong suggestion without it:
 *
 *   stage            which vaccines are in scope at all
 *   pregnancy week   when a pregnancy dose opens, is due, or is late
 *   each child's DOB a child's schedule is counted from birth, per child
 *   the record       a dose already given is done, and moves the next one
 *   her answers      immunity, earlier doses, a weakened immune system
 *   her conditions   hepatitis B decides the baby's first day; HIV, a transplant
 *                    or cancer treatment puts live vaccines on hold
 *   clinician        overrides any of the above
 *
 * `evaluate()` is pure — it takes the context and a date and returns the
 * plan — so every rule can be tested without a database (db/test-vaccine-plan.js).
 */
const clinical = require('../clinical/index.mjs');
const { MOTHER, CHILD, QUESTIONS } = require('./data/vaccineCatalog');
const { inBangla } = require('./i18n/vaccines');

const DAY_MS = 86400000;

/* ------------------------------------------------------------- dates */

const toDate = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Calendar arithmetic on local days, so a DST change cannot shift a date. */
const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + Math.round(n)); return iso(d); };
const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY_MS);
const maxDay = (a, b) => (a > b ? a : b);
const fmt = (day) => toDate(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function ageText(days) {
  if (days < 0) return 'not born yet';
  if (days < 56) return `${Math.floor(days / 7)} week${Math.floor(days / 7) === 1 ? '' : 's'}`;
  const months = Math.floor(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${Math.floor(months / 12)} years`;
}

/* ------------------------------------------------------------ status */

/** Most urgent first — the order the list is shown in. */
const RANK = {
  overdue: 0, due: 1, unrecorded: 2, 'needs-info': 3, discuss: 4, upcoming: 5, done: 6, 'not-allowed': 7, 'not-needed': 8,
};
const OPEN = new Set(['overdue', 'due', 'upcoming']);

function base(id, def, given, child) {
  return {
    id,
    key: child ? `${id}:${child.id}` : id,
    name: def.name,
    short: def.short,
    given,
    childId: child ? String(child.id) : null,
    childName: child ? child.name : null,
    protects: def.protects,
    detail: def.detail,
    caution: def.caution || null,
    forBaby: Boolean(def.forBaby || given === 'child'),
    live: Boolean(def.live),
    status: 'discuss',
    reason: '',
    doses: [],
    nextDose: null,
    needs: [],
    clinician: null,
  };
}

const set = (item, status, reason, extra = {}) => Object.assign(item, { status, reason }, extra);

/* ----------------------------------------------------------- records */

/**
 * Which catalogue entries a record row counts towards. A mother's row counts
 * once (Tdap is tested before tetanus, so it is never read as a TT dose); a
 * child's row can count for several — clinics write "OPV + PCV" on one line.
 */
function classify(row) {
  const name = String(row.name || '');
  if (row.subject === 'child') {
    return Object.entries(CHILD).filter(([, def]) => def.match.test(name)).map(([id]) => id);
  }
  const hit = Object.entries(MOTHER).find(([, def]) => def.match.test(name));
  return hit ? [hit[0]] : [];
}

function doneRecords(rows) {
  return rows
    .filter((r) => r.status === 'done')
    .map((r) => ({
      ids: classify(r),
      subject: r.subject,
      childId: r.child_id == null ? null : String(r.child_id),
      dose: r.dose || null,
      doneOn: String(r.completed_on || r.due_date).slice(0, 10),
    }))
    .filter((r) => r.ids.length)
    .sort((a, b) => (a.doneOn < b.doneOn ? -1 : 1));
}

/* ------------------------------------------------------ mother rules */

function motherRules(ctx) {
  const { stage, today, preg, answers: a } = ctx;
  const mine = ctx.records.filter((r) => r.subject === 'mother');
  const done = (id) => mine.filter((r) => r.ids.includes(id));
  const lastDone = (id) => done(id).at(-1) || null;
  const item = (id) => base(id, MOTHER[id], 'mother');

  /* -------- whooping cough in pregnancy */
  const tdapPregnancy = () => {
    const it = item('tdap');
    if (!preg) {
      return set(it, 'needs-info',
        'Add the first day of your last period so this can be timed — it is given between weeks 27 and 36.',
        { needs: ['pregnancy'] });
    }
    const from = addDays(preg.lmp, 27 * 7);
    const to = addDays(preg.lmp, 36 * 7 + 6);
    const given = done('tdap').find((r) => r.doneOn >= preg.lmp);
    if (given) {
      return set(it, 'done', `Given on ${fmt(given.doneOn)} — the baby gets the antibodies.`, {
        doses: [{ label: 'Single dose', from: given.doneOn, to: null, state: 'done', doneOn: given.doneOn }],
      });
    }
    const dose = { label: 'Single dose', from, to };
    if (preg.week < 27) {
      const weeks = 27 - preg.week;
      return set(it, 'upcoming', `Opens at week 27 — about ${weeks} week${weeks === 1 ? '' : 's'} from now. Earlier in the window gives the baby more antibodies.`, {
        doses: [{ ...dose, state: 'upcoming' }], nextDose: dose,
      });
    }
    if (preg.week <= 36) {
      return set(it, 'due', `You are in the window now (week ${preg.week}). Earlier in it gives the baby more antibodies.`, {
        doses: [{ ...dose, state: 'due' }], nextDose: { ...dose, from: today },
      });
    }
    return set(it, 'due', 'Past the ideal window, but still worth having before the birth.', {
      doses: [{ ...dose, state: 'overdue' }], nextDose: { label: 'Single dose', from: today, to: preg.edd },
    });
  };

  /* -------- whooping cough after the birth, only if missed in pregnancy */
  const tdapAfterBirth = () => {
    const it = item('tdap');
    it.name = 'Whooping cough catch-up (Tdap)';
    it.protects = 'Stops you being the one who brings whooping cough home to the baby';
    const birth = ctx.birth;
    const inPregnancy = birth && done('tdap').some((r) => r.doneOn <= birth && daysBetween(r.doneOn, birth) <= 300);
    if (inPregnancy || a.vx_tdap_preg === 'yes') {
      return set(it, 'not-needed', 'You had it during the pregnancy — the baby already got the antibodies.');
    }
    const after = birth && done('tdap').find((r) => r.doneOn >= birth);
    if (after) return set(it, 'done', `Given on ${fmt(after.doneOn)}.`);
    if (a.vx_tdap_preg === 'no') {
      const dose = { label: 'Single dose', from: today, to: null };
      return set(it, 'due', 'As soon as possible after the birth. It cannot give the baby antibodies now, but it protects them from you catching it.', {
        doses: [{ ...dose, state: 'due' }], nextDose: dose,
      });
    }
    if (a.vx_tdap_preg === 'unsure') {
      return set(it, 'discuss', 'Your antenatal card will show whether you had it. If not, one dose now.');
    }
    return set(it, 'needs-info', 'Tell us whether you had it during the pregnancy.', { needs: ['vx_tdap_preg'] });
  };

  /* -------- tetanus: how many this pregnancy depends on how many before */
  const tetanus = () => {
    const it = item('tt');
    const all = done('tt');
    const answered = /^\d$/.test(String(a.vx_tt_doses ?? '')) ? Number(a.vx_tt_doses) : null;
    const thisPreg = preg ? all.filter((r) => r.doneOn >= preg.lmp) : [];
    const recordedBefore = all.length - thisPreg.length;
    // her answer wins; without one, the record is a lower bound
    const prior = answered ?? recordedBefore;

    const history = thisPreg.map((r, i) => ({
      label: `TT${prior + i + 1}`, from: r.doneOn, to: null, state: 'done', doneOn: r.doneOn,
    }));

    if (prior + thisPreg.length >= 5) {
      return set(it, 'not-needed', 'Five doses in total — that is lifelong protection.', { doses: history });
    }
    const needed = prior === 0 ? 2 : 1;
    if (thisPreg.length >= needed) {
      return set(it, 'done', 'You are covered for this pregnancy.', { doses: history });
    }

    const last = thisPreg.at(-1);
    const from = last ? maxDay(addDays(last.doneOn, 28), today) : today;
    const to = preg ? addDays(preg.edd, -14) : null;
    const remaining = [];
    for (let i = thisPreg.length; i < needed; i += 1) {
      const f = i === thisPreg.length ? from : addDays(from, 28 * (i - thisPreg.length));
      remaining.push({
        label: `TT${prior + i + 1}`, from: f, to, state: f <= today ? 'due' : 'upcoming',
      });
    }
    const next = remaining[0];
    let reason = needed === 2
      ? 'Two doses in this pregnancy, four weeks apart — the second at least two weeks before the birth.'
      : prior >= 2
        ? 'One booster in this pregnancy keeps the protection going.'
        : 'One more dose in this pregnancy completes the first course.';
    if (last) reason = `${next.label} four weeks after the last dose. ${reason}`;
    const needs = [];
    if (answered === null && a.vx_tt_doses !== 'unsure') {
      needs.push('vx_tt_doses');
      reason += ' We counted only what is on your record — tell us how many you had before, and this may drop to one dose.';
    } else if (a.vx_tt_doses === 'unsure') {
      reason += ' With no card to go by, the safe course is two doses.';
    }
    if (to && today > to) reason += ' The birth is close — have it as soon as you can.';
    return set(it, next.state, reason, { doses: [...history, ...remaining], nextDose: next, needs });
  };

  /* -------- yearly flu */
  const flu = () => {
    const it = item('flu');
    const last = lastDone('flu');
    if (last && daysBetween(last.doneOn, today) < 365) {
      const nextYear = addDays(last.doneOn, 365);
      return set(it, 'done', `Had on ${fmt(last.doneOn)}. The next one is due around ${fmt(nextYear)}.`, {
        doses: [{ label: 'This year', from: last.doneOn, to: null, state: 'done', doneOn: last.doneOn }],
      });
    }
    const dose = { label: 'This year', from: today, to: null };
    const reason = stage === 'pregnant'
      ? 'Any trimester — and a dose now passes some protection to the baby.'
      : stage === 'new-mother'
        ? 'Safe while breastfeeding, and it keeps flu away from a young baby.'
        : 'Once a year, ideally before flu season.';
    return set(it, 'due', last ? `Your last dose was over a year ago. ${reason}` : reason, {
      doses: [{ ...dose, state: 'due' }], nextDose: dose,
    });
  };

  /* -------- COVID: national guidance decides, so it is a conversation */
  const covid = () => {
    const it = item('covid');
    const last = lastDone('covid');
    if (last && daysBetween(last.doneOn, today) < 365) {
      return set(it, 'done', `Last dose on ${fmt(last.doneOn)}.`);
    }
    return set(it, 'discuss', stage === 'pregnant'
      ? 'Recommended in pregnancy. Whether you need a dose now depends on your earlier doses — bring your record.'
      : 'Depends on the doses you have had and the current national guidance — ask at your next visit.');
  };

  /* -------- MMR: immunity decides it; pregnancy rules it out for now */
  const mmr = () => {
    const it = item('mmr');
    if (done('mmr').length) return set(it, 'done', `Recorded on ${fmt(lastDone('mmr').doneOn)}.`);
    const rub = a.vx_rubella;
    if (rub === 'yes') return set(it, 'not-needed', 'You said you are immune to rubella.');
    if (stage === 'parent' && rub !== 'no') return null;
    if (stage === 'pregnant') {
      if (!rub) return null; // nothing to say until we know, and it cannot be given now anyway
      return set(it, 'not-allowed', rub === 'no'
        ? 'A live vaccine, so not during pregnancy. Plan it for after the birth — it is safe while breastfeeding.'
        : 'A live vaccine, so not during pregnancy. Your booking bloods show rubella immunity; if you are not immune it is given after the birth.');
    }
    if (rub === 'no') {
      const dose = { label: 'Single dose', from: today, to: null };
      const reason = stage === 'planning'
        ? 'At least one month before you start trying to conceive.'
        : stage === 'new-mother'
          ? 'Any time after the birth — often at the six-week check. Safe while breastfeeding.'
          : 'One catch-up dose protects any future pregnancy.';
      return set(it, 'due', reason, { doses: [{ ...dose, state: 'due' }], nextDose: dose });
    }
    if (rub === 'unsure') {
      return set(it, 'discuss', 'A blood test shows whether you are immune. If you are not, one dose is enough.');
    }
    return set(it, 'needs-info', 'Tell us whether you are immune to rubella.', { needs: ['vx_rubella'] });
  };

  /* -------- chickenpox: two doses, live */
  const varicella = () => {
    const it = item('varicella');
    const d = done('varicella');
    if (d.length >= 2) return set(it, 'done', 'Both doses recorded.');
    const cp = a.vx_chickenpox;
    if (cp === 'yes' && !d.length) return set(it, 'not-needed', 'You have had chickenpox or the vaccine.');
    if ((stage === 'parent' || stage === 'pregnant') && cp !== 'no' && !d.length) return null;
    if (stage === 'pregnant') {
      return set(it, 'not-allowed', 'A live vaccine, so not during pregnancy. Two doses after the birth if you are not immune.');
    }
    if (cp === 'no' || d.length === 1) {
      const from = d.length ? maxDay(addDays(d[0].doneOn, 28), today) : today;
      const doses = [
        ...d.map((r) => ({ label: 'Dose 1', from: r.doneOn, to: null, state: 'done', doneOn: r.doneOn })),
        ...(d.length ? [] : [{ label: 'Dose 1', from, to: null, state: 'due' }]),
        { label: 'Dose 2', from: d.length ? from : addDays(from, 28), to: null, state: d.length && from <= today ? 'due' : 'upcoming' },
      ];
      const next = doses.find((x) => x.state !== 'done');
      const reason = stage === 'planning'
        ? 'Two doses, four to eight weeks apart, finished at least a month before trying to conceive.'
        : `Two doses, four to eight weeks apart.${stage === 'new-mother' ? ' Safe while breastfeeding.' : ' Finish at least a month before any pregnancy.'}`;
      return set(it, next.state, reason, { doses, nextDose: next });
    }
    if (cp === 'unsure') return set(it, 'discuss', 'A blood test shows whether you are immune.');
    return set(it, 'needs-info', 'Tell us whether you have had chickenpox.', { needs: ['vx_chickenpox'] });
  };

  /* -------- hepatitis B: a three-dose course, continued from the record */
  const hepb = () => {
    const it = item('hepb');
    const d = done('hepb');
    if (ctx.has.hepb) {
      return set(it, 'not-needed', 'Hepatitis B is already on your record, so a vaccine cannot help you now. You need follow-up blood tests, and the people you live with should be vaccinated.');
    }
    if (d.length >= 3) return set(it, 'done', 'The full course is recorded.');
    const ans = a.vx_hepb;
    if (ans === 'yes' && !d.length) return set(it, 'not-needed', 'You said you completed the course.');
    if (['parent', 'new-mother'].includes(stage) && ans !== 'no' && !d.length) return null;
    if (ans === 'no' || d.length) {
      // months counted from the first dose; a late dose pushes the rest back
      // by the minimum gaps (four weeks, then eight)
      const anchor = d[0]?.doneOn || today;
      let prev = null;
      const plan = [0, 28, 182].map((offset, i) => {
        if (d[i]) {
          prev = d[i].doneOn;
          return { label: `Dose ${i + 1}`, from: d[i].doneOn, to: null, state: 'done', doneOn: d[i].doneOn };
        }
        let from = addDays(anchor, offset);
        if (prev) from = maxDay(from, addDays(prev, i === 2 ? 56 : 28));
        if (i === d.length) from = maxDay(from, today);
        prev = from;
        return { label: `Dose ${i + 1}`, from, to: null, state: from <= today ? 'due' : 'upcoming' };
      });
      const next = plan.find((x) => x.state !== 'done');
      const reason = d.length
        ? `Continue the course — ${next.label.toLowerCase()} ${next.state === 'due' ? 'is due now' : `from ${fmt(next.from)}`}.`
        : `Three doses: now, one month later and six months after the first.${stage === 'pregnant' ? ' Safe in pregnancy.' : ''}`;
      return set(it, next.state, reason, { doses: plan, nextDose: next });
    }
    if (ans === 'unsure') {
      return set(it, 'discuss', stage === 'pregnant'
        ? 'Hepatitis B screening is part of the routine antenatal blood tests — ask what yours showed.'
        : 'A blood test shows whether you are protected.');
    }
    return set(it, 'needs-info', 'Tell us whether you completed a hepatitis B course.', { needs: ['vx_hepb'] });
  };

  const BY_STAGE = {
    pregnant: [tdapPregnancy, tetanus, flu, covid, hepb, mmr, varicella],
    planning: [mmr, varicella, hepb, flu, covid],
    loss: [mmr, varicella, hepb, flu, covid],
    'new-mother': [tdapAfterBirth, mmr, varicella, flu, covid, hepb],
    parent: [flu, covid, mmr, varicella, hepb],
    general: [flu, covid, hepb, mmr, varicella],
  };
  const items = (BY_STAGE[stage] || BY_STAGE.general).map((rule) => rule()).filter(Boolean);

  /* her own health, applied across every rule above */
  const immuno = a.vx_immuno ?? (ctx.has.immuno ? 'unsure' : undefined);
  for (const it of items) {
    if (it.live && ['due', 'upcoming', 'discuss', 'needs-info'].includes(it.status)) {
      if (immuno === 'yes') {
        set(it, 'not-allowed', 'A live vaccine — not given when the immune system is weakened. Your doctor will advise what to do instead.', { nextDose: null });
      } else if (immuno === 'unsure' && OPEN.has(it.status)) {
        set(it, 'discuss', `${it.reason} Because it is a live vaccine, check with your doctor first if your immune system might be weakened.`);
      }
    }
    if (a.vx_reaction === 'yes' && it.status !== 'done' && it.status !== 'not-needed') {
      it.caution = [it.caution, 'You have had a severe reaction to a vaccine before — tell the vaccinator, who may want to watch you for a while afterwards.']
        .filter(Boolean).join(' ');
    }
  }
  return items;
}

/* ------------------------------------------------------- child rules */

function childRules(ctx, child) {
  const { today, answers: a } = ctx;
  const age = daysBetween(child.dob, today);
  const theirs = ctx.records.filter((r) => r.subject === 'child'
    && (r.childId === String(child.id) || (r.childId === null && ctx.children.length === 1)));
  const saidUpToDate = (ctx.stage === 'new-mother' ? a.baby_vax : a.child_vax) === 'Yes';
  const nothingRecorded = theirs.length === 0;

  const items = [];
  for (const [id, def] of Object.entries(CHILD)) {
    if (def.whenMother && !ctx.has[def.whenMother]) continue;
    if (Boolean(def.girls) !== age > 5 * 365) continue;
    const it = base(id, def, 'child', child);
    const done = theirs.filter((r) => r.ids.includes(id));

    if (def.girls) {
      if (child.gender !== 'female') continue;
      const from = addDays(child.dob, def.girls.from);
      const dose = { label: 'Single dose', from: maxDay(from, today), to: addDays(child.dob, def.girls.to) };
      if (done.length) {
        set(it, 'done', `Recorded on ${fmt(done[0].doneOn)}.`);
      } else if (today < from) {
        set(it, 'upcoming', `From ${fmt(from)}, when ${child.name} turns 10.`, { doses: [{ ...dose, state: 'upcoming' }], nextDose: dose });
      } else {
        set(it, 'due', `Free for girls of 10 to 14, at school or an EPI centre. If ${child.name} already had it at school, mark it done.`, { doses: [{ ...dose, state: 'due' }], nextDose: dose });
      }
      items.push(it);
      continue;
    }

    if (id === 'hepb0') {
      const at = done[0];
      if (at) {
        set(it, 'done', `Given on ${fmt(at.doneOn)}.`, { doses: [{ label: 'At birth', from: at.doneOn, to: null, state: 'done', doneOn: at.doneOn }] });
      } else if (age <= 7) {
        const dose = { label: 'At birth', from: today, to: addDays(child.dob, 7) };
        set(it, age <= 1 ? 'due' : 'overdue', `Hepatitis B is on your record. ${child.name} needs this ${age <= 1 ? 'within 24 hours of birth' : 'today; it can still help in the first week'}. Go back to the hospital and ask for the vaccine and HBIG.`, {
          doses: [{ ...dose, state: age <= 1 ? 'due' : 'overdue' }], nextDose: dose,
        });
      } else {
        set(it, 'discuss', `Hepatitis B is on your record. If ${child.name} was not vaccinated on the day of birth, give the pentavalent doses on time and ask for a hepatitis B blood test at 9 to 12 months.`);
      }
      items.push(it);
      continue;
    }

    if (def.recurring) {
      const { start, every, end } = def.recurring;
      if (age > end) continue;
      const last = done.at(-1);
      const from = last ? addDays(last.doneOn, every) : addDays(child.dob, start);
      const dose = { label: last ? 'Next round' : 'First round', from, to: addDays(from, def.graceDays) };
      const state = today < from ? 'upcoming' : 'due';
      set(it, state, state === 'upcoming'
        ? `${dose.label} from ${fmt(from)}, then every six months until age five.`
        : 'A round is due — ask at the clinic or the next national campaign day.', {
        doses: [
          ...done.map((r) => ({ label: 'Round', from: r.doneOn, to: null, state: 'done', doneOn: r.doneOn })),
          { ...dose, state },
        ],
        nextDose: { ...dose, from: maxDay(from, today) },
      });
      items.push(it);
      continue;
    }

    const doses = [];
    let prev = null;
    def.doses.forEach((d, i) => {
      if (done[i]) {
        doses.push({ label: d.label, from: done[i].doneOn, to: null, state: 'done', doneOn: done[i].doneOn });
        prev = done[i].doneOn;
        return;
      }
      let from = addDays(child.dob, d.at);
      if (prev && d.gap) from = maxDay(from, addDays(prev, d.gap));
      const to = addDays(from, def.graceDays);
      const state = today < from ? 'upcoming' : today <= to ? 'due' : 'overdue';
      doses.push({ label: d.label, from, to, state });
      // the next dose is counted from when this one can actually be given
      prev = state === 'upcoming' ? from : today;
    });

    const next = doses.find((x) => x.state !== 'done');
    if (next && def.since && addDays(child.dob, def.doses[0].at) < def.since) {
      set(it, 'discuss', `This joined the routine schedule in ${toDate(def.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}, when ${child.name} was already older. Check the card for a dose from the 2025 campaign, and ask the clinic if there is none.`, { doses });
    } else if (!next) {
      set(it, 'done', `All ${doses.length === 1 ? 'recorded' : `${doses.length} doses recorded`}.`, { doses });
    } else if (next.state === 'overdue' && age > def.until) {
      set(it, 'discuss', `${next.label} was missed and ${child.name} is past the usual age for it — ask the clinic whether a catch-up dose is still needed.`, { doses });
    } else if (next.state === 'overdue' && saidUpToDate && nothingRecorded) {
      set(it, 'unrecorded', `You said ${child.name}'s vaccinations are up to date, but ${next.label.toLowerCase()} is not on the record. If it was given, mark it done so the plan is right.`, { doses });
    } else if (next.state === 'overdue') {
      set(it, 'overdue', `${next.label} was due on ${fmt(next.from)}. A late dose still counts — the course does not start again.`, {
        doses, nextDose: { ...next, from: today },
      });
    } else if (next.state === 'due') {
      set(it, 'due', `${next.label} is due now, at ${ageText(age)}.`, { doses, nextDose: { ...next, from: today } });
    } else {
      set(it, 'upcoming', `${next.label} on or after ${fmt(next.from)}, at ${ageText(daysBetween(child.dob, next.from))}.`, {
        doses, nextDose: next,
      });
    }

    if (def.live && ['due', 'overdue', 'upcoming', 'unrecorded'].includes(it.status)) {
      if (a.vx_child_immuno === 'yes') {
        set(it, 'discuss', `A live vaccine — with a weakened immune system the doctor decides whether and when ${child.name} has it.`, { nextDose: null });
      } else if (a.vx_child_immuno === 'unsure') {
        it.caution = 'A live vaccine. If there is any doubt about the immune system, mention it before the dose.';
      }
    }
    if (id === 'bcg' && ctx.has.hiv && it.status !== 'done') {
      it.caution = 'Tell the vaccinator about the HIV on your record. If the baby’s own test is positive, BCG waits until treatment has started.';
    }
    if (a.vx_child_reaction === 'yes' && it.status !== 'done') {
      it.caution = [it.caution, `${child.name} has had a severe reaction before — tell the vaccinator.`].filter(Boolean).join(' ');
    }
    items.push(it);
  }
  return items;
}

/* ------------------------------------------------------- clinician */

const DECISIONS = ['recommend', 'not-needed', 'postpone', 'given'];

function applyDecisions(items, decisions, makeMissing) {
  const out = [...items];
  for (const d of decisions) {
    const key = d.child_id ? `${d.vaccine_id}:${d.child_id}` : d.vaccine_id;
    let it = out.find((x) => x.key === key);
    if (!it) {
      it = makeMissing(d);
      if (!it) continue;
      out.push(it);
    }
    const note = d.note ? ` “${d.note}”` : '';
    it.clinician = {
      decision: d.decision, note: d.note || null, until: d.until || null, by: d.decided_by_name || null, on: d.updated_at || null,
    };
    if (d.decision === 'recommend' && it.status !== 'done') {
      const from = it.nextDose?.from || d.today;
      set(it, 'due', `Your clinician recommends this.${note}`, {
        nextDose: it.nextDose || { label: 'Dose', from, to: null },
      });
    } else if (d.decision === 'not-needed') {
      set(it, 'not-needed', `Your clinician says you do not need this.${note}`, { nextDose: null });
    } else if (d.decision === 'postpone') {
      set(it, 'upcoming', `Your clinician has postponed this${d.until ? ` until ${fmt(d.until)}` : ''}.${note}`, {
        nextDose: d.until ? { label: it.nextDose?.label || 'Dose', from: d.until, to: null } : null,
      });
    } else if (d.decision === 'given') {
      set(it, 'done', `Your clinician recorded this as given.${note}`, { nextDose: null });
    }
  }
  return out;
}

/* ------------------------------------------------------------ plan */

const sortItems = (items) => items.sort((x, y) => RANK[x.status] - RANK[y.status]
  || (x.nextDose?.from || '9999').localeCompare(y.nextDose?.from || '9999'));

/**
 * The plan, from a context. Pure: no database, no clock except `today`.
 *
 * ctx = {
 *   stage, today: 'YYYY-MM-DD',
 *   lmp: 'YYYY-MM-DD' | null,
 *   children: [{ id, name, dob, gender }],
 *   conditions: users.conditions,
 *   answers: users.intake,
 *   records: vaccinations rows,
 *   decisions: vaccine_decisions rows,
 * }
 */
function evaluate(input) {
  const today = input.today;
  const stage = ['pregnant', 'planning', 'new-mother', 'loss', 'parent', 'general'].includes(input.stage) ? input.stage : 'general';
  const answers = input.answers && typeof input.answers === 'object' ? input.answers : {};

  let preg = null;
  if (stage === 'pregnant' && input.lmp) {
    const week = Math.max(0, Math.min(42, Math.floor(daysBetween(input.lmp, today) / 7)));
    preg = { lmp: String(input.lmp).slice(0, 10), week, edd: addDays(input.lmp, 280) };
  }

  const children = (input.children || [])
    .filter((c) => c && c.dob && daysBetween(c.dob, today) >= 0)
    .map((c) => ({
      id: c.id, name: c.name || 'Your child', dob: String(c.dob).slice(0, 10), gender: /^(f|girl)/i.test(String(c.gender || '')) ? 'female' : c.gender || null,
    }))
    .sort((x, y) => (x.dob < y.dob ? 1 : -1));
  // the routine childhood schedule ends at five; girls have one more dose from ten
  // and a child's doses belong to the two stages that are about a child
  const young = !['new-mother', 'parent'].includes(stage) ? [] : children.filter((c) => {
    const age = daysBetween(c.dob, today);
    return age <= 5 * 365 || (c.gender === 'female' && age >= 9 * 365.25 && age < CHILD.hpv.girls.to);
  });

  const known = clinical.conditionsIn(input.conditions, { pregnant: stage === 'pregnant', stage }).filter((c) => !c.past).map((c) => c.id);
  const has = {
    hepb: known.includes('hepb'),
    hiv: known.includes('hiv'),
    immuno: known.some((id) => ['hiv', 'transplant', 'cancer', 'aps'].includes(id)),
  };

  const ctx = {
    stage, today, preg, answers, children, has,
    birth: children[0]?.dob || null,
    records: doneRecords(input.records || []),
  };

  const decisions = (input.decisions || []).map((d) => ({ ...d, today }));
  const mine = decisions.filter((d) => !d.child_id);

  const mother = sortItems(applyDecisions(motherRules(ctx), mine, (d) => {
    const def = MOTHER[d.vaccine_id];
    return def ? set(base(d.vaccine_id, def, 'mother'), 'discuss', '') : null;
  }));

  const childPlans = young.map((c) => {
    const theirs = decisions.filter((d) => String(d.child_id) === String(c.id));
    return {
      id: String(c.id),
      name: c.name,
      dob: c.dob,
      age: ageText(daysBetween(c.dob, today)),
      items: sortItems(applyDecisions(childRules(ctx, c), theirs, (d) => {
        const def = CHILD[d.vaccine_id];
        return def ? set(base(d.vaccine_id, def, 'child', c), 'discuss', '') : null;
      })),
    };
  });

  /* the questions worth asking her, with what she already said */
  const questions = QUESTIONS
    .filter((q) => (q.needsChild ? young.length > 0 : q.stages.includes(stage)))
    .map((q) => ({
      id: q.id,
      text: q.text,
      hint: q.hint || null,
      options: q.options.map(([value, label]) => ({ value, label })),
      answer: answers[q.id] ?? null,
    }));
  const missing = questions.filter((q) => q.answer === null).map((q) => q.id);
  if (stage === 'pregnant' && !preg) missing.unshift('pregnancy');

  const all = [...mother, ...childPlans.flatMap((c) => c.items)];
  const counts = {};
  for (const it of all) counts[it.status] = (counts[it.status] || 0) + 1;

  return {
    today,
    schedule: 'Bangladesh EPI (children) · WHO maternal immunisation guidance',
    context: {
      stage,
      pregnancyWeek: preg?.week ?? null,
      dueDate: preg?.edd ?? null,
      olderChildren: ['new-mother', 'parent'].includes(stage) ? children.length - young.length : 0,
    },
    mother,
    children: childPlans,
    questions,
    missing,
    counts,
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

const localToday = () => iso(new Date());

module.exports = {
  evaluate,
  cleanAnswers,
  DECISIONS,
  /** catalogue ids a clinician may decide on, per subject */
  vaccineIds: { mother: Object.keys(MOTHER), child: Object.keys(CHILD) },

  /** Everything the rules need about one account, read in one go. */
  async contextFor(userId) {
    // required lazily so the pure engine above can be tested with no database
    const db = require('../config/db');
    const vaccinationModel = require('./vaccinationModel');
    const { HERE } = require('./childModel');
    const [user, pregnancy, children, records] = await Promise.all([
      db.one('SELECT id, stage, intake, conditions FROM users WHERE id = $1', [userId]),
      db.one('SELECT lmp FROM pregnancies WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [userId]),
      db.sql(`SELECT id, name, dob, gender FROM children c WHERE user_id = $1 AND ${HERE} ORDER BY dob DESC`, [userId]),
      vaccinationModel.all(userId),
    ]);
    if (!user) return null;

    let decisions = [];
    try {
      decisions = await db.sql(
        `SELECT d.vaccine_id, d.child_id, d.decision, d.note, d.until, d.updated_at,
                u.name AS decided_by_name
           FROM vaccine_decisions d
           LEFT JOIN users u ON u.id = d.decided_by
          WHERE d.user_id = $1`,
        [userId],
      );
    } catch (err) {
      // before migration 0026 is applied the plan still works, without overrides
      if (err.code !== '42P01') throw err;
    }

    return {
      stage: user.stage,
      conditions: user.conditions || '',
      today: localToday(),
      lmp: pregnancy?.lmp || null,
      children,
      answers: user.intake && typeof user.intake === 'object' ? user.intake : {},
      records,
      decisions,
    };
  },

  /**
   * Store her answers to the tailoring questions on users.intake, beside the
   * rest of her questionnaire. A null clears an answer.
   */
  async saveAnswers(userId, body) {
    const db = require('../config/db');
    const clean = cleanAnswers(body);
    const set = Object.fromEntries(Object.entries(clean).filter(([, v]) => v !== null));
    const drop = Object.keys(clean).filter((k) => clean[k] === null);
    await db.run(
      `UPDATE users SET intake = (COALESCE(intake, '{}'::jsonb) || $2::jsonb) - $3::text[]
        WHERE id = $1`,
      [userId, JSON.stringify(set), drop],
    );
    return clean;
  },

  /** `lang`: 'bn' for her own screen. The clinician and the AI layer read the English. */
  async planFor(userId, lang) {
    const ctx = await this.contextFor(userId);
    const plan = ctx ? evaluate(ctx) : null;
    return lang === 'bn' ? inBangla(plan) : plan;
  },

  /**
   * Record or clear a clinician's decision. One per vaccine per person, so a
   * second decision replaces the first rather than stacking.
   */
  async decide(userId, clinicianUserId, { vaccineId, childId = null, decision, note = null, until = null }) {
    const db = require('../config/db');
    if (decision === 'clear') {
      await db.run(
        `DELETE FROM vaccine_decisions
          WHERE user_id = $1 AND vaccine_id = $2 AND COALESCE(child_id, 0) = COALESCE($3::int, 0)`,
        [userId, vaccineId, childId],
      );
      return;
    }
    await db.run(
      `INSERT INTO vaccine_decisions (user_id, child_id, vaccine_id, decision, note, until, decided_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, (COALESCE(child_id, 0)), vaccine_id)
       DO UPDATE SET decision = EXCLUDED.decision, note = EXCLUDED.note, until = EXCLUDED.until,
                     decided_by = EXCLUDED.decided_by, updated_at = now()`,
      [userId, childId, vaccineId, decision, note, until, clinicianUserId],
    );
  },
};
