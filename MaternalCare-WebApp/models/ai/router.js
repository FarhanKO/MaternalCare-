/**
 * Who answers: the rules, Haiku, or Sonnet.
 *
 *   1. RULES, always first, on every save, for everybody, free, no internet
 *      service involved. They alone decide how urgent something is.
 *
 *        lane       when                                      what leaves the server
 *        ---------  ----------------------------------------  -----------------------
 *        clear      nothing wrong logged                      nothing
 *        simple     the rules know it, it is new and it is    nothing
 *                   not getting worse
 *        emergency  the rules say hospital now                nothing: no waiting for AI
 *        private    self-harm, violence, and the like         nothing, ever
 *        complex    see REASONS below                         the 30-day file, to Sonnet
 *
 *   2. SONNET, for a complex case only. Its review goes to her doctor, who can
 *      change it, send it or drop it. She reads nothing the doctor has not sent.
 *
 *   3. HAIKU, for everyday habits only (sleep, water, food, movement, mood,
 *      routine). It gets no symptoms and no readings, and is told which
 *      subjects it may touch by record.topicsFor.
 *
 * Neither model can change, delay or soften what the rules said.
 */
const { createHash } = require('crypto');
const clinical = require('../../clinical/index.mjs');
const record = require('./record');

/** How long a symptom may go on, in days, before the rules' standard answer is not enough. */
const TOO_LONG = { today: 3, check: 3, soon: 3, watch: 7 };
const TOO_LONG_MILD = 14;
/** A symptom that has gone and come back this often in three weeks. */
const RETURNS = 3;
const RETURN_WINDOW = 21;
const SEVERAL = 3;
/** The same case is not reviewed again within this many days unless it changes. */
const AGAIN_AFTER_DAYS = 7;

const STRENGTH = { mild: 0, mid: 1, high: 2, severe: 3 };
/** Entries older than this are history, not how she is now (as in the rules). */
const CURRENT = 3;

/** One key for a symptom however it was typed: "matha betha" and "Headache" are one. */
const keyOf = (judged) => (judged.known
  ? judged.signs.map((s) => s.sign.id).sort().join('+')
  : `?${createHash('sha256').update(clinical.tidy(judged.name)).digest('hex').slice(0, 12)}`);

/** Separate spells of one symptom: a new one starts after two days without it. */
function spells(dates) {
  let n = 0;
  let last = null;
  for (const d of [...new Set(dates)].sort()) {
    if (last === null || record.daysBetween(last, d) > 2) n += 1;
    last = d;
  }
  return n;
}

/**
 * The lane for one person (her, or her child) and, when it is complex, why.
 *
 *   assessment   what the rules said: assessPerson or assessChild
 *   symptomDays  the journal's history: { date, name, intensity, day_number }
 *   readings     her readings, by day (none for a child)
 */
function route({
  who, ctx = {}, assessment, symptomDays = [], readings = [], conditions = [], today, privateFor,
}) {
  const label = (j) => record.labelOf(j, privateFor);
  const now = assessment.judged.filter((j) => (j.old ?? 0) <= CURRENT && (j.known || j.level !== 'none'));
  const hidden = now.filter(record.isPrivate);
  const open = now.filter((j) => !record.isPrivate(j));
  const urgency = assessment.urgency;
  const done = (lane, reasons = []) => ({
    lane, reasons, urgency,
    symptoms: open.map((j) => ({ key: keyOf(j), name: label(j), level: j.level })),
  });

  if (hidden.length || assessment.findings.some((f) => f.private && clinical.atLeast(f.level, 'today'))) return done('private');
  if (urgency === 'emergency') return done('emergency');

  const reasons = [];
  const why = (code, key, text) => { if (!reasons.some((r) => r.code === code && r.key === key)) reasons.push({ code, key, text }); };

  // the journal's history under the same keys, so other words for it still count
  const past = new Map();
  for (const d of symptomDays) {
    const j = clinical.judge({ name: d.name, intensity: d.intensity, daysPresent: d.day_number }, ctx, who);
    if (record.isPrivate(j)) continue;
    const k = keyOf(j);
    if (!past.has(k)) past.set(k, []);
    past.get(k).push(d);
  }

  for (const j of open) {
    const key = keyOf(j);
    const name = label(j);
    const seen = past.get(key) || [];
    if (!j.known) why('unknown', key, `The app's rules do not recognise this: ${name}.`);

    const days = Math.max(Number(j.entry?.daysPresent) || 1, ...seen.filter((d) => record.daysBetween(d.date, today) <= CURRENT).map((d) => d.day_number || 1));
    const strength = STRENGTH[j.entry?.intensity] ?? 1;
    const limit = j.level === 'watch' && strength === 0 ? TOO_LONG_MILD : TOO_LONG[j.level];
    if (limit && days >= limit) why('continued', key, `${name}: day ${days}, still there.`);

    const week = seen.filter((d) => record.daysBetween(d.date, today) <= 7);
    const mildest = Math.min(strength, ...week.map((d) => STRENGTH[d.intensity] ?? 1));
    if (strength >= STRENGTH.high && mildest < strength) why('worsening', key, `${name}: stronger than earlier this week.`);

    const times = spells(seen.filter((d) => record.daysBetween(d.date, today) <= RETURN_WINDOW).map((d) => d.date));
    if (times >= RETURNS) why('returned', key, `${name}: came back ${times} times in three weeks.`);

    const onRecord = conditions.filter((c) => !c.past && !c.private && c.points >= 25);
    if (onRecord.length && clinical.atLeast(j.level, 'soon')) {
      why('with-condition', key, `${name}, with ${onRecord.map((c) => c.en).join(' and ')} on her record.`);
    }
  }

  // several at once that no rule ties together
  const kinds = new Set(open.map(keyOf));
  if (kinds.size >= SEVERAL && !assessment.findings.some((f) => f.kind === 'together')) {
    why('several', [...kinds].sort().join(','), `${kinds.size} symptoms at the same time: ${open.map(label).join(', ')}.`);
  }

  // a reading outside its range on two or more days in two weeks
  const off = new Map();
  for (const r of readings) {
    if (record.daysBetween(r.date, today) > 14) continue;
    for (const f of clinical.readVitals(r, { ...ctx, today: r.date })) {
      if (!clinical.atLeast(f.level, 'soon')) continue;
      if (!off.has(f.id)) off.set(f.id, new Set());
      off.get(f.id).add(r.date);
    }
  }
  const READING = { bp: 'Blood pressure', sugar: 'Fasting sugar', temp: 'Temperature', heart: 'Pulse', fetal: 'Baby’s heart rate' };
  for (const [id, dates] of off) {
    if (dates.size >= 2) why('readings', id, `${READING[id]} outside its range on ${dates.size} days in two weeks.`);
  }

  if (reasons.length) return done('complex', reasons);
  return done(open.length ? 'simple' : 'clear');
}

const reasonKeys = (reasons) => reasons.map((r) => `${r.code}:${r.key}`).sort();

/**
 * Whether a complex case needs a new review, given the last one for the same
 * person. The same case is looked at once a week; a new reason, or the rules
 * calling it more urgent, is looked at straight away.
 */
function needsReview(decision, last, now = Date.now()) {
  if (decision.lane !== 'complex') return false;
  if (!last) return true;
  const before = new Set(reasonKeys(last.reasons));
  const changed = reasonKeys(decision.reasons).some((k) => !before.has(k))
    || clinical.RANK[decision.urgency] > clinical.RANK[last.urgency];
  if (changed) return true;
  // still on the doctor's list: asking again adds nothing
  if (last.status === 'waiting') return false;
  return now - new Date(last.created_at).getTime() >= AGAIN_AFTER_DAYS * 86400000;
}

/** The decision for her and, where she has one, her child, from record.gather's facts. */
function routeAll(facts) {
  const mother = route({
    who: 'mother',
    ctx: { stage: facts.stage, week: facts.pregnancy?.week ?? null, postpartumDays: facts.daysSinceBirth },
    assessment: facts.assessment,
    symptomDays: facts.symptomDays,
    readings: facts.readings,
    conditions: facts.conditions,
    today: facts.today,
    privateFor: facts.who,
  });
  const child = facts.child ? route({
    who: 'child',
    ctx: { ageMonths: facts.child.ageMonths },
    assessment: facts.child.assessment,
    symptomDays: facts.child.symptomDays,
    today: facts.today,
    privateFor: facts.who,
  }) : null;
  return { mother, child };
}

module.exports = {
  route, routeAll, needsReview, reasonKeys, spells, TOO_LONG, TOO_LONG_MILD, AGAIN_AFTER_DAYS,
};
