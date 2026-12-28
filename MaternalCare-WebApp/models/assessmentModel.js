/**
 * Assessment Model — one card for every stage, made of separate answers.
 *
 * Pregnant, planning, after a birth or raising a child, she gets the same
 * card: how much risk, what to do, and behind a tap what it was judged from.
 * Which topics are behind that tap depends on her stage.
 *
 * Nothing here judges her. The clinical rules did that already, and the WHO
 * standards place her child's measurements. This file only arranges what they
 * said, and it keeps two promises:
 *
 *   * Scores are never averaged. Each topic keeps its own answer, and the most
 *     urgent one leads the card, so a calm topic cannot dilute a dangerous one.
 *   * A topic with nothing measured says that. It is never shown as fine.
 *
 * `build` is pure, so `npm run assess:test` needs no database.
 */
const clinical = require('../clinical/index.mjs');
const childModel = require('./childModel');
const strings = require('./i18n/risk');
const { words, fill } = require('./i18n/assessment');

const DAY = 86400000;
const TONE_ORDER = { high: 0, medium: 1, none: 2, low: 3 };
const toneOf = (level) => ({
  emergency: 'high', today: 'high', check: 'medium', soon: 'medium', watch: 'medium',
}[level] || 'low');
const worstTone = (items) => items.reduce((a, i) => (TONE_ORDER[i.tone] < TONE_ORDER[a] ? i.tone : a), 'low');

/** A child has no score, only an urgency: this is how far along the line it sits. */
const CHILD_FILL = {
  none: 8, watch: 15, soon: 40, check: 40, today: 75, emergency: 95,
};
const CHILD_LEVEL = {
  none: 'low', watch: 'low', soon: 'medium', check: 'medium', today: 'high', emergency: 'high',
};

/** How many days a child's measurement still speaks for them. */
const growthKeeps = (ageMonths) => (ageMonths < 12 ? 60 : 180);

/** What was logged: one entry for each sign, the most urgent first. */
function signItems(findings, w) {
  return findings.map((f) => ({
    name: f.title, text: f.text, status: w.levels[f.level], tone: toneOf(f.level), private: Boolean(f.private),
  }));
}

function signsTopic(id, who, findings, mild, w) {
  const items = signItems(findings, w);
  if (items.length) {
    const lead = clinical.worst(findings.map((f) => f.level));
    return { id, who, title: w.topics[id], status: w.levels[lead], tone: toneOf(lead), items };
  }
  if (mild.length) {
    return {
      id, who, title: w.topics[id], status: w.nothingUrgent, tone: 'low', items: mild.map((name) => ({ name, text: w.mild, tone: 'low' })),
    };
  }
  return {
    id, who, title: w.topics[id], status: w.noneLogged, tone: 'none', items: [{ text: who === 'child' ? w.childNoneLoggedText : w.noneLoggedText, tone: 'none' }],
  };
}

/** Entries the rules read and found nothing pressing in. */
const mildNames = (judged, lang) => [...new Set((judged || [])
  .filter((j) => !clinical.atLeast(j.level, 'soon') && !j.signs.some((s) => s.sign.private))
  .map((j) => (lang === 'bn' && j.lead?.sign.bn) || j.name))];

const joined = (detail, advice, w) => (advice ? `${detail}${w.stop} ${advice}` : detail);

/* ------------------------------------------------------------ herself */

function motherTopics(raw, rules, history, w, lang) {
  const factor = (id) => rules.factors.find((f) => f.id === id);
  const reading = (id) => {
    const f = factor(id);
    if (!f) return null;
    const v = raw.vitals.find((x) => x.id === id);
    const found = rules.findings.find((x) => x.metric === id);
    const when = !Number.isFinite(v?.age) ? null
      : v.age <= 0 ? w.today : v.age === 1 ? w.yesterday : fill(w.daysAgo, { n: v.age });
    return {
      name: f.name,
      text: joined(f.detail, found?.text, w),
      when: f.band === 'missing' ? null : when,
      status: w.bands[f.band] ?? w.needsWatch,
      tone: f.band === 'missing' ? 'none' : f.band === 'ok' ? 'low' : toneOf(v?.level === 'none' ? 'watch' : v?.level),
    };
  };
  const single = (id, item) => item && {
    id, who: 'self', title: w.topics[id], status: item.status, tone: item.tone, items: [{ ...item, name: undefined }],
  };

  const topics = [
    signsTopic('signs', 'self', rules.findings.filter((f) => f.kind === 'symptom' || f.kind === 'together'), mildNames(raw.judged, lang), w),
    single('bp', reading('bp')),
    single('sugar', reading('sugar')),
  ];

  const other = ['temp', 'heart', 'fetal'].map(reading).filter(Boolean);
  if (other.length) {
    const tone = worstTone(other);
    topics.push({
      id: 'other', who: 'self', title: w.topics.other, status: other.find((i) => i.tone === tone).status, tone, items: other,
    });
  }

  for (const id of ['age', 'week']) {
    const f = factor(id);
    if (!f) continue;
    const found = rules.findings.find((x) => x.kind === id);
    const tone = f.band === 'missing' ? 'none' : found || f.points >= 55 ? 'high' : f.points >= 20 ? 'medium' : 'low';
    topics.push(single(id, {
      text: joined(f.detail, found?.text, w),
      tone,
      status: tone === 'none' ? w.unknown : tone === 'low' ? fill(w[id], raw.factors.find((x) => x.id === id).vars) : w.needsWatch,
    }));
  }

  const past = rules.factors.filter((f) => /^(prev_|c:|multiples|many_births|rh$)/.test(f.id));
  topics.push(past.length ? {
    id: 'history',
    who: 'self',
    title: w.topics.history,
    status: fill(w.things, { n: past.length }),
    tone: past.some((f) => f.points >= 55) ? 'high' : 'medium',
    items: past.map((f) => ({
      name: f.name, text: f.detail, tone: f.points >= 55 ? 'high' : 'medium', private: Boolean(f.private),
    })),
  } : {
    id: 'history', who: 'self', title: w.topics.history, status: w.noHistory, tone: 'none', items: [{ text: w.noHistoryText, tone: 'none' }],
  });

  if (raw.stage === 'planning' && history.folicAcid) {
    const yes = history.folicAcid === 'yes';
    topics.push(single('folic', {
      text: yes ? w.folicYesText : w.folicNoText, status: yes ? w.folicYes : w.folicNo, tone: yes ? 'low' : 'medium',
    }));
  }
  return topics.filter(Boolean);
}

/* ---------------------------------------------------------- her child */

const COLUMN = { weight: ['weight_kg', 'kg'], height: ['height_cm', 'cm'], head: ['head_cm', 'cm'] };

/** The newest value of each measurement on the WHO curve for this child. */
function growthItems(child, w, today) {
  const sex = childModel.sexOf(child);
  return Object.entries(COLUMN).map(([key, [column, unit]]) => {
    const name = w.measures[key];
    const row = [...(child.growth || [])].reverse().find((r) => Number.isFinite(r[column]));
    if (!row) {
      return {
        key, name, text: w.growthMissing, status: w.growthBands.missing, tone: 'none',
      };
    }
    if (!sex) {
      return {
        key, name, text: w.growthNoSex, status: w.unknown, tone: 'none',
      };
    }
    const value = row[column];
    const days = Math.floor((today - new Date(`${String(row.date).slice(0, 10)}T00:00:00`)) / DAY);
    if (days > growthKeeps(row.age_months)) {
      return {
        key, name, text: fill(w.growthOld, { value, unit, n: days }), status: w.growthBands.old, tone: 'none',
      };
    }
    const z = childModel.zScore(key, sex, row.age_months, value);
    if (z === null) return null;
    const band = z < -3 ? 'severe-low' : z < -2 ? 'low' : z > 3 ? 'severe-high' : z > 2 ? 'high' : 'expected';
    // being tall is not a finding; a head growing far too large is
    const level = band === 'low' || band === 'severe-low' || (key === 'head' && band === 'severe-high') ? 'soon'
      : band === 'expected' || key === 'height' ? 'none' : 'watch';
    const median = childModel.referenceCurve(sex, key, 60).p50[Math.round(row.age_months)];
    const advice = { soon: w.growthLow, watch: w.growthHigh }[level];
    return {
      key,
      name,
      level,
      low: band === 'low' || band === 'severe-low',
      text: [fill(w.growthText, { value, unit, median: Math.round(median * 10) / 10 }), advice].filter(Boolean).join(' '),
      status: w.growthBands[band],
      tone: toneOf(level),
    };
  }).filter(Boolean);
}

function childTopics(child, w, today) {
  const topics = [signsTopic('childSigns', 'child', child.care.findings, child.care.noted || [], w)];
  // the WHO standards stop at five years
  const growth = child.ageMonths <= 60 ? growthItems(child, w, today) : [];
  if (growth.length) {
    const tone = worstTone(growth);
    const lead = growth.find((i) => i.tone === tone);
    topics.push({
      id: 'growth',
      who: 'child',
      title: w.topics.growth,
      status: tone === 'high' || tone === 'medium' ? `${lead.name}: ${lead.status}` : lead.status,
      tone,
      items: growth.map(({ key, level, low, ...item }) => item),
    });
  }
  if (child.vaccines?.known) {
    const { overdue } = child.vaccines;
    const text = overdue.length ? fill(w.vaccinesDueText, { list: overdue.slice(0, 6).join(', ') }) : w.vaccinesOkText;
    const status = overdue.length ? fill(w.vaccinesDue, { n: overdue.length }) : w.vaccinesOk;
    const tone = overdue.length ? 'medium' : 'low';
    topics.push({
      id: 'vaccines', who: 'child', title: w.topics.vaccines, status, tone, items: [{ text, tone }],
    });
  }
  return { topics, growth };
}

/* ----------------------------------------------------------- the card */

/** Up to two reasons for the headline. Something private is never one of them. */
const reasonsOf = (findings, level) => findings
  .filter((f) => f.level === level && level !== 'none' && !f.private).slice(0, 2).map((f) => f.title);

/** For a clinician the sentences are about her, and carry no advice to her. */
const aboutHer = (text) => String(text ?? '').replace(/\byour\b/g, 'her').replace(/\bYour\b/g, 'Her');

function build({
  raw, rules, history = {}, child = null, lang = 'en', forDoctor = false, today = new Date(),
}) {
  const w = words(lang);
  if (forDoctor) {
    const bare = (list) => list.map((f) => ({ ...f, text: '' }));
    rules = {
      ...rules,
      findings: bare(rules.findings),
      factors: rules.factors.map((f) => ({ ...f, detail: f.id.startsWith('c:') ? '' : aboutHer(f.detail) })),
    };
    if (child) child = { ...child, care: { ...child.care, findings: bare(child.care.findings) } };
  }
  const topics = motherTopics(raw, rules, history, w, lang);
  const calm = (list, text) => (list.some((t) => t.tone === 'high' || t.tone === 'medium') ? w.watching : text);

  const known = rules.level !== 'unknown';
  const urgent = rules.urgency !== 'none';
  const action = urgent ? rules.action
    : !known ? w.measureFirst
      : { label: rules.action.label, text: rules.level === 'low' ? calm(topics, w.calm) : w.careful };
  const people = [{
    who: 'self',
    name: null,
    level: rules.level,
    label: rules.label,
    score: known ? rules.score : null,
    fill: known ? Math.max(3, rules.score) : 0,
    urgency: rules.urgency,
    action,
    reasons: reasonsOf(rules.findings, rules.urgency),
  }];

  if (child) {
    const { topics: theirs, growth } = childTopics(child, w, today);
    const name = child.name || w.child;
    const urgency = clinical.worst([child.care.urgency, ...growth.map((g) => g.level || 'none')]);
    const say = clinical.urgency(urgency, lang);
    const small = growth.filter((g) => g.low).map((g) => g.name);
    const reasons = [
      ...reasonsOf(child.care.findings, urgency),
      ...(urgency === 'soon' && small.length ? [fill(w.growthFlag, { name, what: small.join(', ') })] : []),
    ].slice(0, 2);
    topics.push(...theirs);
    people.push({
      who: 'child',
      name,
      level: CHILD_LEVEL[urgency],
      label: strings.level(CHILD_LEVEL[urgency], lang),
      score: null,
      fill: CHILD_FILL[urgency],
      urgency,
      action: urgency === 'none' ? { label: say.label, text: calm(theirs, w.childCalm) } : say,
      reasons,
    });
  }

  // whoever needs someone soonest leads; when level, a parent came for the child
  const childFirst = raw.stage === 'parent' ? 1 : 0;
  people.sort((a, b) => clinical.RANK[b.urgency] - clinical.RANK[a.urgency]
    || (childFirst ? (b.who === 'child') - (a.who === 'child') : (a.who === 'child') - (b.who === 'child')));
  topics.sort((a, b) => people.findIndex((p) => p.who === a.who) - people.findIndex((p) => p.who === b.who)
    || TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);

  if (forDoctor) {
    for (const p of people) p.action = { label: p.action === w.measureFirst ? w.noPressure : p.action.label, text: '' };
  }
  return { people, topics };
}

module.exports = {
  build,
  mildNames,

  /** The child's side of the card: growth and doses, read beside the alerts. */
  async childFor(user, child, care) {
    const vaccinationModel = require('./vaccinationModel');
    const [growth, doses] = await Promise.all([childModel.growth(child.id), vaccinationModel.all(user.id)]);
    const theirs = doses.filter((d) => d.subject === 'child');
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return {
      name: child.name,
      gender: child.gender,
      ageMonths: child.ageMonths,
      growth,
      care,
      vaccines: {
        known: theirs.length > 0,
        overdue: theirs.filter((d) => d.status !== 'done' && String(d.due_date).slice(0, 10) < day)
          .map((d) => [d.name, d.dose].filter(Boolean).join(' ')),
      },
    };
  },
};
