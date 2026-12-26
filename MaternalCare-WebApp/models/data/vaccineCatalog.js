/**
 * The vaccine catalogue: what each vaccine is, and the facts the rules need.
 *
 * Content only. Nothing here decides who needs what — that is
 * models/vaccinePlanModel.js. Keeping the two apart means the wording can be
 * edited without touching a rule, and a rule can be checked without reading
 * prose.
 *
 * Sources: the Bangladesh EPI schedule for children as reported by the press
 * in 2025-26 (typhoid joined it at 15 months in August 2026; HPV is one dose
 * for girls of 10 to 14). The DGHS page itself could not be opened, so a
 * clinician should check these dates against the printed card. And WHO maternal
 * immunisation guidance (TT/Td, Tdap, influenza) for the mother. The record
 * names the seed and the clinic cards use are matched by `match`, so a dose
 * already on her vaccination record counts towards the plan.
 */

const DAY = 1;
const WEEK = 7 * DAY;
const MONTH = 30.44 * DAY;

/* ------------------------------------------------------------ mother */

const MOTHER = {
  tdap: {
    name: 'Whooping cough (Tdap)',
    short: 'Tdap',
    match: /tdap|whooping|pertussis/i,
    protects: 'Protects your newborn from whooping cough in their first weeks',
    detail:
      'Given in every pregnancy, not once in a lifetime. The antibodies you make cross the placenta and cover the baby for the months before their own immunisations begin — which is exactly when whooping cough is most dangerous to them.',
    forBaby: true,
    live: false,
  },
  tt: {
    name: 'Tetanus (TT / Td)',
    short: 'TT',
    // checked after tdap, so "Tdap" is never counted as a tetanus-only dose
    match: /\btt\d?\b|tetanus|\btd\b/i,
    protects: 'Prevents tetanus in you and in the newborn',
    detail:
      'Five doses across a lifetime give lasting protection. How many you need in this pregnancy depends on how many you have already had — usually two if you have had none, one booster if you have had some.',
    live: false,
  },
  flu: {
    name: 'Influenza (seasonal)',
    short: 'Flu',
    match: /influenza|\bflu\b/i,
    protects: 'Lowers the chance of severe flu, which hits harder in pregnancy and after birth',
    detail:
      'The inactivated vaccine is safe before conception, in any trimester and while breastfeeding. A dose in pregnancy also passes some protection to the baby for their first months.',
    live: false,
  },
  covid: {
    name: 'COVID-19',
    short: 'COVID',
    match: /covid/i,
    protects: 'Reduces the risk of severe illness, in pregnancy and outside it',
    detail:
      'Safe in pregnancy and while breastfeeding. Whether you need a dose now depends on what you have already had and how long ago, so the national guidance and your record decide it.',
    live: false,
  },
  mmr: {
    name: 'Measles, mumps and rubella (MMR)',
    short: 'MMR',
    match: /\bmmr\b|rubella|measles/i,
    protects: 'Rubella in early pregnancy can seriously harm a baby',
    detail:
      'Only needed if you are not already immune to rubella. A blood test can tell you. It is a live vaccine, so it is given before a pregnancy or after the birth — never during one.',
    caution: 'Avoid becoming pregnant for one month after an MMR dose.',
    live: true,
  },
  varicella: {
    name: 'Chickenpox (varicella)',
    short: 'Varicella',
    match: /varicella|chickenpox/i,
    protects: 'Chickenpox caught in pregnancy can be severe for both of you',
    detail:
      'Only needed if you have never had chickenpox and were never vaccinated. Two doses, four to eight weeks apart. A live vaccine, so not given during pregnancy.',
    caution: 'Avoid becoming pregnant for one month after the last dose.',
    live: true,
  },
  hepb: {
    name: 'Hepatitis B',
    short: 'Hep B',
    match: /hep(atitis)?[\s-]*b\b/i,
    protects: 'Prevents hepatitis B, which can pass to a baby at birth',
    detail:
      'A three-dose course over six months. Safe in pregnancy. Worth having if you were never vaccinated, especially if anyone at home carries hepatitis B.',
    live: false,
  },
};

/* ------------------------------------------------------------- child */

/*
 * Each dose: when it is due (days after birth), and the shortest gap allowed
 * after the dose before it — the gap is what decides a catch-up date when an
 * earlier dose was late. `graceDays` is how long after the due day a dose is
 * still "on time" before it is shown as overdue. `until` is the age (days)
 * after which a missed dose is a question for the clinic rather than a date
 * this app can give.
 */
const CHILD = {
  hepb0: {
    name: 'Hepatitis B birth dose',
    short: 'Hep B birth',
    match: /hep(atitis)?[\s-]*b\b.*(birth|\b0\b|zero)|birth.*hep(atitis)?[\s-]*b\b|\bhbig\b/i,
    protects: 'Stops hepatitis B passing from you to the baby at birth',
    detail:
      'Within 24 hours of birth, with hepatitis B immunoglobulin (HBIG) where it is available. The three pentavalent doses finish the protection.',
    live: false,
    // only offered when hepatitis B is on the mother's record
    whenMother: 'hepb',
    doses: [{ label: 'At birth', at: 0 }],
    graceDays: 1,
    until: 7 * DAY,
  },
  bcg: {
    name: 'BCG',
    short: 'BCG',
    match: /\bbcg\b/i,
    protects: 'Protects against severe forms of childhood tuberculosis',
    detail:
      'Given as early as possible, usually before leaving the hospital. It leaves a small scar on the upper arm, which is normal.',
    live: true,
    doses: [{ label: 'At birth', at: 0 }],
    graceDays: 14,
    until: 365 * DAY,
  },
  penta: {
    name: 'Pentavalent (DPT–HepB–Hib)',
    short: 'Penta',
    match: /penta|\bdtp\b|\bdpt\b/i,
    protects: 'Diphtheria, whooping cough, tetanus, hepatitis B and Hib in one injection',
    detail:
      'Three doses, four weeks apart. A mild fever or a sore leg for a day afterwards is common and expected.',
    live: false,
    doses: [
      { label: 'Dose 1', at: 6 * WEEK },
      { label: 'Dose 2', at: 10 * WEEK, gap: 4 * WEEK },
      { label: 'Dose 3', at: 14 * WEEK, gap: 4 * WEEK },
    ],
    graceDays: 28,
    until: 5 * 365 * DAY,
  },
  polio: {
    name: 'Polio (OPV + IPV)',
    short: 'OPV',
    match: /\bopv\b|\bipv\b|polio/i,
    protects: 'Polio — oral drops, with an injected dose for stronger protection',
    detail:
      'Given at the same visits as the pentavalent doses, so these are not extra trips. The injected (fIPV) doses come with the first and third.',
    live: true,
    doses: [
      { label: 'OPV1 + fIPV1', at: 6 * WEEK },
      { label: 'OPV2', at: 10 * WEEK, gap: 4 * WEEK },
      { label: 'OPV3 + fIPV2', at: 14 * WEEK, gap: 4 * WEEK },
    ],
    graceDays: 28,
    until: 5 * 365 * DAY,
  },
  pcv: {
    name: 'Pneumococcal (PCV)',
    short: 'PCV',
    match: /\bpcv\b|pneumo/i,
    protects: 'The bacteria behind most childhood pneumonia',
    detail: 'Three doses, at the same visits as the pentavalent ones.',
    live: false,
    doses: [
      { label: 'Dose 1', at: 6 * WEEK },
      { label: 'Dose 2', at: 10 * WEEK, gap: 4 * WEEK },
      { label: 'Dose 3', at: 14 * WEEK, gap: 4 * WEEK },
    ],
    graceDays: 28,
    until: 2 * 365 * DAY,
  },
  mr: {
    name: 'Measles and rubella (MR)',
    short: 'MR',
    match: /\bmr\b|measles|rubella/i,
    protects: 'Measles is one of the most contagious illnesses there is',
    detail:
      'Two doses. The first is the one most often missed, because by nine months the early visits are over and it is easy to lose track of.',
    live: true,
    doses: [
      { label: 'Dose 1', at: Math.round(9 * MONTH) },
      { label: 'Dose 2', at: Math.round(15 * MONTH), gap: 4 * WEEK },
    ],
    graceDays: 28,
    until: 5 * 365 * DAY,
  },
  tcv: {
    name: 'Typhoid (TCV)',
    short: 'Typhoid',
    match: /\btcv\b|typhoid/i,
    protects: 'Typhoid, which spreads through unsafe water and food',
    detail: 'One injection, at the same visit as the second measles and rubella dose.',
    live: false,
    doses: [{ label: 'Single dose', at: Math.round(15 * MONTH) }],
    // when it joined the routine schedule; older children were covered by a campaign
    since: '2026-08-01',
    graceDays: 28,
    until: 5 * 365 * DAY,
  },
  hpv: {
    name: 'HPV (cervical cancer)',
    short: 'HPV',
    match: /\bhpv\b|cervical|papilloma/i,
    protects: 'The virus behind almost all cervical cancer',
    detail: 'One free dose for girls of 10 to 14, usually given at school in classes 5 to 9, or at an EPI centre.',
    live: false,
    // the one dose that comes after the early childhood schedule
    girls: { from: 10 * 365.25, to: 15 * 365.25 },
    graceDays: 365,
    until: 15 * 365.25,
  },
  vita: {
    name: 'Vitamin A supplement',
    short: 'Vit A',
    match: /vit(amin)?\.?\s*a\b/i,
    protects: 'Supports vision and lowers the risk of severe infection',
    detail:
      'Not a vaccine, but it runs on the same card. A capsule every six months from six months of age until five years — usually given in national campaign rounds.',
    live: false,
    // recurring rather than a fixed course
    recurring: { start: Math.round(6 * MONTH), every: Math.round(6 * MONTH), end: Math.round(59 * MONTH) },
    graceDays: 60,
    until: Math.round(59 * MONTH),
  },
};

/*
 * The questions that tailor the plan. Stored on users.intake under these
 * keys, as short codes, so they live with the rest of her questionnaire.
 *
 * `stages` says when a question is worth asking. A woman with a toddler is
 * not asked how many tetanus doses she had before a pregnancy she is not in.
 */
const QUESTIONS = [
  {
    id: 'vx_rubella',
    text: 'Are you immune to rubella (German measles)?',
    hint: 'Vaccinated as a child, or a blood test said so.',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'general'],
  },
  {
    id: 'vx_chickenpox',
    text: 'Have you had chickenpox, or the chickenpox vaccine?',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: ['loss', 'planning', 'new-mother', 'general'],
  },
  {
    id: 'vx_hepb',
    text: 'Have you completed a hepatitis B vaccine course?',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: ['loss', 'planning', 'pregnant', 'general'],
  },
  {
    id: 'vx_tt_doses',
    text: 'How many tetanus (TT/Td) doses had you had before this pregnancy?',
    hint: 'Your vaccination card or an earlier pregnancy record will say.',
    options: [['0', 'None'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5 or more'], ['unsure', 'Not sure']],
    stages: ['pregnant'],
  },
  {
    id: 'vx_tdap_preg',
    text: 'Did you have the whooping cough (Tdap) vaccine during your last pregnancy?',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: ['new-mother'],
  },
  {
    id: 'vx_immuno',
    text: 'Is your immune system weakened by an illness or treatment?',
    hint: 'For example HIV, chemotherapy, an organ transplant or long-term steroids.',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
  },
  {
    id: 'vx_reaction',
    text: 'Have you ever had a severe allergic reaction to a vaccine?',
    options: [['yes', 'Yes'], ['no', 'No']],
    stages: ['loss', 'planning', 'pregnant', 'new-mother', 'parent', 'general'],
  },
  {
    id: 'vx_child_immuno',
    text: 'Does your child have a weakened immune system?',
    hint: 'Diagnosed by a doctor — for example after a serious illness or on treatment.',
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
    stages: [],
    needsChild: true,
  },
  {
    id: 'vx_child_reaction',
    text: 'Has your child had a severe reaction to a vaccine?',
    options: [['yes', 'Yes'], ['no', 'No']],
    stages: [],
    needsChild: true,
  },
];

module.exports = { MOTHER, CHILD, QUESTIONS, DAY, WEEK, MONTH };
