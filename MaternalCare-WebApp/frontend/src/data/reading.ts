import type { NewsGroup, NewsSubject } from '@/lib/api';

export type LifeStage = 'planning' | 'pregnant' | 'new-mother' | 'parent' | 'loss';

export type DiagramKind =
  | 'side-sleep' | 'iron' | 'glucose' | 'latch' | 'tummy-time' | 'cycle'
  | 'nausea' | 'scan' | 'movements' | 'generic';

/** One article's words, kept apart from the list: they load when she opens Community. */
export interface ArticleText {
  hook: string;
  why: string;
  /** what to do, and one line on it */
  steps: [string, string][];
  caution?: string;
}

export type ReadingLang = 'en' | 'bn';
type Words = Record<ReadingLang, string>;

export interface Article {
  id: string;
  title: Words;
  readMins: number;
  diagram: DiagramKind;
  stages: LifeStage[];
  /** the public page to read more on; the article is in our own words */
  source: keyof typeof SOURCES;
  /** what in her own record brings it to the top */
  subject?: NewsSubject;
  /** the warning signs: never below the first few, whatever else is hers */
  pinned?: boolean;
  /** shown only to someone whose record points to `subject` */
  onlyHers?: boolean;
  /**
   * The gestational weeks this is written for, inclusive. Omitted on articles
   * that hold at any point in the stage — those always stay in the list.
   */
  weeks?: [number, number];
  /** has weeks, and still belongs in the list of someone who gave no dates */
  undated?: boolean;
  /** Shown on the card when the week is what put it there. */
  timing?: Words;
}

/** Picks the generated thumbnail drawn beside each headline. */
export type NewsImage =
  | 'sleep' | 'nutrition' | 'bp' | 'vaccine' | 'movement' | 'mind' | 'exercise'
  | 'screening' | 'hydration' | 'feeding' | 'recovery' | 'fertility' | 'clinic' | 'child';

/** Personal circumstances a story can be matched against. */
export type NewsFlag = 'rh-negative' | 'older-mother' | 'low-hydration';

export interface NewsItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  source: string;
  ago: string;
  /** question-and-answer pieces read differently to habit/behaviour pieces */
  kind: 'qa' | 'habit' | 'research' | 'guidance';
  /** opens in a new tab when the story is clicked */
  url: string;
  image: NewsImage;
  /** what makes this story relevant to a particular mother */
  match?: {
    /** symptom labels from the logger, matched case-insensitively */
    symptoms?: string[];
    flags?: NewsFlag[];
    /** inclusive week range this is worth reading in */
    weeks?: [number, number];
  };
}

/* ------------------------------------------------------------------ reading */

/** Where to read more. The app may name these; it never copies them. */
export const SOURCES = {
  sickness: { name: 'NHS: morning sickness', url: 'https://www.nhs.uk/pregnancy/common-symptoms/vomiting-and-morning-sickness/' },
  scans: { name: 'NHS: ultrasound scans in pregnancy', url: 'https://www.nhs.uk/pregnancy/your-pregnancy-care/ultrasound-scans/' },
  movements: { name: 'NHS: your baby’s movements', url: 'https://www.nhs.uk/pregnancy/keeping-well/your-babys-movements/' },
  pregnancySleep: { name: 'NHS: tiredness and sleep in pregnancy', url: 'https://www.nhs.uk/pregnancy/common-symptoms/tiredness/' },
  antenatal: { name: 'WHO: antenatal care', url: 'https://www.who.int/news/item/07-11-2016-new-guidelines-on-antenatal-care-for-a-positive-pregnancy-experience' },
  pregnancyHelp: { name: 'NHS: symptoms to get help for in pregnancy', url: 'https://www.nhs.uk/pregnancy/common-symptoms/pregnancy-symptoms-you-need-to-get-help-for/' },
  preeclampsia: { name: 'NHS: pre-eclampsia', url: 'https://www.nhs.uk/conditions/pre-eclampsia/' },
  gdm: { name: 'NHS: gestational diabetes', url: 'https://www.nhs.uk/conditions/gestational-diabetes/' },
  birthPlan: { name: 'WHO: health promotion for maternal and newborn health', url: 'https://www.who.int/publications/i/item/9789241508742' },
  labour: { name: 'NHS: signs that labour has begun', url: 'https://www.nhs.uk/pregnancy/labour-and-birth/signs-that-labour-has-begun/' },
  inducing: { name: 'NHS: inducing labour', url: 'https://www.nhs.uk/pregnancy/labour-and-birth/inducing-labour/' },
  pregnancyMood: { name: 'NHS: depression in pregnancy', url: 'https://www.nhs.uk/pregnancy/mental-health-in-pregnancy-and-after-the-birth/depression/' },
  pregnancyFood: { name: 'NHS: a healthy diet in pregnancy', url: 'https://www.nhs.uk/pregnancy/keeping-well/have-a-healthy-diet/' },
  tetanus: { name: 'WHO: tetanus', url: 'https://www.who.int/news-room/fact-sheets/detail/tetanus' },
  pregnancyAsthma: { name: 'NHS: asthma and pregnancy', url: 'https://www.nhs.uk/pregnancy/existing-health-conditions/asthma/' },
  latch: { name: 'NHS: how to latch a baby on', url: 'https://www.nhs.uk/best-start-in-life/baby/feeding-your-baby/breastfeeding/how-to-breastfeed/latching-on/' },
  babyPlay: { name: 'NHS: keeping a baby or toddler active', url: 'https://www.nhs.uk/baby/babys-development/play-and-learning/keep-baby-or-toddler-active/' },
  afterBirth: { name: 'CDC: urgent maternal warning signs', url: 'https://www.cdc.gov/hearher/maternal-warning-signs/index.html' },
  postnatal: { name: 'WHO: care of the mother and newborn after birth', url: 'https://www.who.int/publications/i/item/9789240045989' },
  postnatalMood: { name: 'NHS: postnatal depression', url: 'https://www.nhs.uk/mental-health/conditions/post-natal-depression/overview/' },
  babySleep: { name: 'The Lullaby Trust: safer sleep', url: 'https://www.lullabytrust.org.uk/baby-safety/safer-sleep-information/' },
  newParentRest: { name: 'NHS: sleep and tiredness after having a baby', url: 'https://www.nhs.uk/baby/support-and-services/sleep-and-tiredness-after-having-a-baby/' },
  vaccines: { name: 'WHO: immunization', url: 'https://www.who.int/news-room/fact-sheets/detail/immunization-coverage' },
  cycle: { name: 'NHS: fertility in the menstrual cycle', url: 'https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/' },
  folic: { name: 'NHS: vitamins and supplements in pregnancy', url: 'https://www.nhs.uk/pregnancy/keeping-well/pregnancy-vitamins-and-supplements/' },
  planning: { name: 'NHS: planning your pregnancy', url: 'https://www.nhs.uk/pregnancy/trying-for-a-baby/planning-your-pregnancy/' },
  infertility: { name: 'NHS: infertility', url: 'https://www.nhs.uk/conditions/infertility/' },
  childSleep: { name: 'WHO: sleep and play under five', url: 'https://www.who.int/news/item/24-04-2019-to-grow-up-healthy-children-need-to-sit-less-and-play-more' },
  diarrhoea: { name: 'WHO: diarrhoeal disease', url: 'https://www.who.int/news-room/fact-sheets/detail/diarrhoeal-disease' },
  pneumonia: { name: 'WHO: pneumonia in children', url: 'https://www.who.int/news-room/fact-sheets/detail/pneumonia' },
  childFood: { name: 'WHO: feeding infants and young children', url: 'https://www.who.int/news-room/fact-sheets/detail/infant-and-young-child-feeding' },
  childFever: { name: 'NHS: fever in children', url: 'https://www.nhs.uk/conditions/fever-in-children/' },
  miscarriage: { name: 'NHS: miscarriage', url: 'https://www.nhs.uk/conditions/miscarriage/' },
  grief: { name: 'NHS: grief after bereavement or loss', url: 'https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/grief-bereavement-loss/' },
  pressure: { name: 'NHS: high blood pressure', url: 'https://www.nhs.uk/conditions/high-blood-pressure-hypertension/' },
  diabetes: { name: 'NHS: symptoms of type 2 diabetes', url: 'https://www.nhs.uk/conditions/type-2-diabetes/symptoms/' },
  anaemia: { name: 'NHS: iron deficiency anaemia', url: 'https://www.nhs.uk/conditions/iron-deficiency-anaemia/' },
  insomnia: { name: 'NHS: insomnia', url: 'https://www.nhs.uk/conditions/insomnia/' },
  depression: { name: 'NHS: depression', url: 'https://www.nhs.uk/mental-health/conditions/depression/' },
  smoke: { name: 'WHO: household air pollution', url: 'https://www.who.int/news-room/fact-sheets/detail/household-air-pollution-and-health' },
  diet: { name: 'WHO: healthy diet', url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet' },
} as const;

/** Every article, by stage. The words are in data/articles/en.ts and bn.ts. */
export const ARTICLES: Article[] = [
  /* PREGNANT, the most pressing first */
  {
    id: 'p-danger', title: { en: 'Signs that mean hospital today', bn: 'যে লক্ষণে আজই হাসপাতাল' },
    readMins: 2, diagram: 'generic', stages: ['pregnant'], source: 'pregnancyHelp', pinned: true,
  },
  {
    id: 'p-first', title: { en: 'Your first visit, and what to ask for', bn: 'প্রথম চেকআপে কী কী দেখাবেন' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'antenatal',
    weeks: [1, 13], undated: true, timing: { en: 'Best before 12 weeks', bn: '১২ সপ্তাহের আগে ভালো' },
  },
  {
    id: 'a-nausea', title: { en: 'Sickness that will not wait for morning', bn: 'বমি ভাব শুধু সকালে নয়' },
    readMins: 3, diagram: 'nausea', stages: ['pregnant'], source: 'sickness',
    weeks: [4, 16], timing: { en: 'Usually eases by 14 weeks', bn: 'সাধারণত ১৪ সপ্তাহে কমে' },
  },
  {
    id: 'a-scan', title: { en: 'What the dating scan actually checks', bn: 'প্রথম আলট্রাসাউন্ডে কী দেখা হয়' },
    readMins: 3, diagram: 'scan', stages: ['pregnant'], source: 'scans',
    weeks: [8, 16], timing: { en: 'Offered at 11–14 weeks', bn: '১১–১৪ সপ্তাহে হয়' },
  },
  {
    id: 'a-glucose', title: { en: 'Understanding your glucose screening', bn: 'গর্ভে সুগার পরীক্ষা বুঝে নিন' },
    readMins: 3, diagram: 'glucose', stages: ['pregnant'], source: 'gdm', subject: 'sugar',
    weeks: [22, 30], timing: { en: 'Offered at 24–28 weeks', bn: '২৪–২৮ সপ্তাহে হয়' },
  },
  {
    id: 'a-movements', title: { en: 'Counting movements, and what actually matters', bn: 'বাচ্চার নড়াচড়া: কোনটা আসল কথা' },
    readMins: 3, diagram: 'movements', stages: ['pregnant'], source: 'movements',
    weeks: [24, 42], timing: { en: 'From 24 weeks', bn: '২৪ সপ্তাহ থেকে' },
  },
  {
    id: 'a-sleep', title: { en: 'Sleeping safely in the third trimester', bn: 'শেষ তিন মাসে নিরাপদ ঘুম' },
    readMins: 3, diagram: 'side-sleep', stages: ['pregnant'], source: 'pregnancySleep', subject: 'sleep',
    weeks: [26, 42], timing: { en: 'From 28 weeks', bn: '২৮ সপ্তাহ থেকে' },
  },
  {
    id: 'p-plan', title: { en: 'Five things to settle before the birth', bn: 'প্রসবের আগে যে পাঁচটা ঠিক রাখবেন' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'birthPlan',
    weeks: [28, 38], timing: { en: 'Ready by 36 weeks', bn: '৩৬ সপ্তাহের মধ্যে' },
  },
  {
    id: 'p-labour', title: { en: 'Is this labour? When to leave home', bn: 'এটা কি প্রসবব্যথা? কখন বের হবেন' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'labour',
    weeks: [36, 42], timing: { en: 'From 37 weeks', bn: '৩৭ সপ্তাহ থেকে' },
  },
  {
    id: 'p-overdue', title: { en: 'Your date has passed: what to do now', bn: 'তারিখ পেরিয়ে গেলে কী করবেন' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'inducing',
    weeks: [40, 42], timing: { en: 'From 40 weeks', bn: '৪০ সপ্তাহ থেকে' },
  },
  {
    id: 'p-bp', title: { en: 'Blood pressure in pregnancy', bn: 'গর্ভে রক্তচাপ' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'preeclampsia', subject: 'pressure',
  },
  {
    id: 'p-sugar', title: { en: 'Keeping blood sugar steady in pregnancy', bn: 'গর্ভে সুগার ঠিক রাখা' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'gdm', subject: 'sugar',
  },
  {
    id: 'a-iron', title: { en: 'Iron, and why it peaks from here', bn: 'আয়রন এখন কেন সবচেয়ে বেশি লাগে' },
    readMins: 4, diagram: 'iron', stages: ['pregnant'], source: 'antenatal', subject: 'iron',
    weeks: [16, 42], timing: { en: 'Second half', bn: 'দ্বিতীয় ভাগে' },
  },
  {
    id: 'p-food', title: { en: 'What to put on your plate', bn: 'প্লেটে কী কী রাখবেন' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'pregnancyFood', subject: 'food',
  },
  {
    id: 'p-vaccine', title: { en: 'The vaccine that protects your baby at birth', bn: 'যে টিকা জন্মের সময় বাচ্চাকে বাঁচায়' },
    readMins: 2, diagram: 'generic', stages: ['pregnant'], source: 'tetanus', subject: 'vaccine',
  },
  {
    id: 'p-mind', title: { en: 'When pregnancy feels heavy on the mind', bn: 'গর্ভে মন ভারী লাগলে' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'pregnancyMood', subject: 'mind',
  },
  {
    id: 'p-breathing', title: { en: 'Asthma, smoke and your pregnancy', bn: 'গর্ভে হাঁপানি আর ধোঁয়া' },
    readMins: 3, diagram: 'generic', stages: ['pregnant'], source: 'pregnancyAsthma', subject: 'breathing',
  },
  /* NEW_MOTHER */
  {
    id: 'm-danger', title: { en: 'Warning signs for you after the birth', bn: 'প্রসবের পর মায়ের বিপদের লক্ষণ' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'afterBirth', pinned: true,
  },
  {
    id: 'm-newborn', title: { en: 'Five signs a newborn needs hospital', bn: 'নবজাতকের যে পাঁচ লক্ষণে হাসপাতাল' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'postnatal', pinned: true,
  },
  {
    id: 'b-latch', title: { en: 'What a good latch actually looks like', bn: 'বুকের দুধ ঠিকমতো ধরা কেমন' },
    readMins: 4, diagram: 'latch', stages: ['new-mother'], source: 'latch',
  },
  {
    id: 'm-safe-sleep', title: { en: 'How to put your baby down to sleep', bn: 'বাচ্চাকে নিরাপদে ঘুম পাড়ানো' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'babySleep',
  },
  {
    id: 'm-mood', title: { en: 'Baby blues, or something more?', bn: 'প্রসবের পর মন খারাপ: কখন চিন্তার' },
    readMins: 3, diagram: 'generic', stages: ['new-mother'], source: 'postnatalMood', subject: 'mind',
  },
  {
    id: 'm-vaccine', title: { en: 'Your baby’s first vaccines', bn: 'বাচ্চার প্রথম টিকা' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'vaccines', subject: 'vaccine',
  },
  {
    id: 'b-tummy', title: { en: 'Tummy time without the tears', bn: 'কান্না ছাড়া উপুড় হয়ে খেলা' },
    readMins: 3, diagram: 'tummy-time', stages: ['new-mother'], source: 'babyPlay',
  },
  {
    id: 'm-pressure', title: { en: 'Blood pressure after the birth', bn: 'প্রসবের পর রক্তচাপ' },
    readMins: 3, diagram: 'generic', stages: ['new-mother'], source: 'preeclampsia', subject: 'pressure',
  },
  {
    id: 'm-sugar', title: { en: 'After diabetes in pregnancy', bn: 'গর্ভকালীন ডায়াবেটিসের পর' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'gdm', subject: 'sugar',
  },
  {
    id: 'm-rest', title: { en: 'Rest when nights are broken', bn: 'ভাঙা ভাঙা ঘুমে বিশ্রাম' },
    readMins: 2, diagram: 'generic', stages: ['new-mother'], source: 'newParentRest', subject: 'sleep',
  },
  /* PLANNING */
  {
    id: 'c-folic', title: { en: 'Folic acid, before anything else', bn: 'সবার আগে ফলিক অ্যাসিড' },
    readMins: 2, diagram: 'generic', stages: ['planning'], source: 'folic',
  },
  {
    id: 'c-check', title: { en: 'The check-up before you try', bn: 'চেষ্টা শুরুর আগে একবার চেকআপ' },
    readMins: 3, diagram: 'generic', stages: ['planning'], source: 'planning',
  },
  {
    id: 'c-cycle', title: { en: 'Finding your fertile window', bn: 'উর্বর দিনগুলো চেনা' },
    readMins: 4, diagram: 'cycle', stages: ['planning'], source: 'cycle',
  },
  {
    id: 'c-help', title: { en: 'When it is taking longer than you hoped', bn: 'সময় বেশি লাগলে' },
    readMins: 3, diagram: 'generic', stages: ['planning'], source: 'infertility',
  },
  /* PARENT */
  {
    id: 'k-fever', title: { en: 'Fever: what to do, and when to go', bn: 'জ্বর: কী করবেন, কখন যাবেন' },
    readMins: 3, diagram: 'generic', stages: ['parent'], source: 'childFever',
  },
  {
    id: 'k-diarrhoea', title: { en: 'Loose stools: saline, zinc and food', bn: 'ডায়রিয়া: স্যালাইন, জিংক ও খাবার' },
    readMins: 3, diagram: 'generic', stages: ['parent'], source: 'diarrhoea',
  },
  {
    id: 'k-cough', title: { en: 'A cough, or pneumonia? Count the breaths', bn: 'কাশি না নিউমোনিয়া? শ্বাস গুনুন' },
    readMins: 2, diagram: 'generic', stages: ['parent'], source: 'pneumonia',
  },
  {
    id: 'k-food', title: { en: 'Feeding a child under two', bn: 'দুই বছরের কম বাচ্চার খাবার' },
    readMins: 3, diagram: 'generic', stages: ['parent'], source: 'childFood', subject: 'food',
  },
  {
    id: 'k-vaccine', title: { en: 'Catching up on missed vaccines', bn: 'বাদ পড়া টিকা পুষিয়ে নেওয়া' },
    readMins: 2, diagram: 'generic', stages: ['parent'], source: 'vaccines', subject: 'vaccine',
  },
  {
    id: 'd-sleep', title: { en: 'Sleep needs from one to five years', bn: 'এক থেকে পাঁচ বছরে কতটা ঘুম' },
    readMins: 3, diagram: 'generic', stages: ['parent'], source: 'childSleep',
  },
  /* LOSS: nothing here or below may be about a baby or a pregnancy to come */
  {
    id: 'e-body', title: { en: 'What your body does after a loss', bn: 'হারানোর পর শরীরে কী হয়' },
    readMins: 3, diagram: 'generic', stages: ['loss'], source: 'miscarriage',
  },
  {
    id: 'e-grief', title: { en: 'Grief does not follow a timetable', bn: 'শোকের কোনো সময়সূচি নেই' },
    readMins: 3, diagram: 'generic', stages: ['loss'], source: 'grief', subject: 'mind',
  },
  {
    id: 'e-visit', title: { en: 'What to ask at your check-up', bn: 'চেকআপে কী জিজ্ঞেস করবেন' },
    readMins: 2, diagram: 'generic', stages: ['loss'], source: 'miscarriage',
  },
  /* Shown only when her own record points to the subject */
  {
    id: 'g-pressure', title: { en: 'Blood pressure: knowing your number', bn: 'রক্তচাপ: নিজের সংখ্যাটা জানুন' },
    readMins: 3, diagram: 'generic', stages: ['planning', 'parent', 'loss'], source: 'pressure', subject: 'pressure', onlyHers: true,
  },
  {
    id: 'g-sugar', title: { en: 'Blood sugar: the quiet signs', bn: 'রক্তের সুগার: নীরব লক্ষণ' },
    readMins: 3, diagram: 'generic', stages: ['planning', 'parent', 'loss'], source: 'diabetes', subject: 'sugar', onlyHers: true,
  },
  {
    id: 'g-iron', title: { en: 'Always tired? It may be low iron', bn: 'সব সময় ক্লান্ত? আয়রন কম হতে পারে' },
    readMins: 3, diagram: 'iron', stages: ['pregnant', 'new-mother', 'planning', 'parent', 'loss'], source: 'anaemia', subject: 'iron', onlyHers: true,
    weeks: [1, 15],
  },
  {
    id: 'g-sleep', title: { en: 'Getting your sleep back', bn: 'ঘুম ফিরিয়ে আনা' },
    readMins: 3, diagram: 'generic', stages: ['pregnant', 'planning', 'parent', 'loss'], source: 'insomnia', subject: 'sleep', onlyHers: true,
  },
  {
    id: 'g-mind', title: { en: 'When low days keep coming', bn: 'বারবার মন খারাপ হলে' },
    readMins: 3, diagram: 'generic', stages: ['planning', 'parent'], source: 'depression', subject: 'mind', onlyHers: true,
  },
  {
    id: 'g-breathing', title: { en: 'Easier breathing at home', bn: 'ঘরে সহজে শ্বাস নেওয়া' },
    readMins: 3, diagram: 'generic', stages: ['new-mother', 'planning', 'parent', 'loss'], source: 'smoke', subject: 'breathing', onlyHers: true,
  },
  {
    id: 'g-food', title: { en: 'A plate that keeps you going', bn: 'শক্তি ধরে রাখার খাবার' },
    readMins: 3, diagram: 'generic', stages: ['new-mother', 'planning', 'parent', 'loss'], source: 'diet', subject: 'food', onlyHers: true,
  },
];

/** Said in the heading of the reading box; the words are in i18n. */
export type ReadingHeading = 'planning' | 'loss' | 'parent' | 'newMother' | 'undated' | 'week';

/**
 * How strongly an article belongs at the top for her.
 *
 * What her own record points to comes first, then what is written for just
 * these weeks: the narrower the weeks, the sooner it stops being useful, so
 * "your date has passed" stands above advice for the whole second half.
 */
function weight(article: Article, week: number | null, interests: NewsSubject[]): number {
  const rank = article.subject ? interests.indexOf(article.subject) : -1;
  const hers = rank < 0 ? 0 : 100 - rank * 30;
  const timely = week && article.weeks ? Math.max(0, 90 - 5 * (article.weeks[1] - article.weeks[0])) : 0;
  return hers ? hers + timely / 10 : Math.max(timely, article.pinned ? 65 : 0);
}

/** How many are shown at first, so the box does not overwhelm, and how many each "Load more" adds. */
export const READING_FIRST = 4;
export const READING_STEP = 2;

/**
 * The warning signs are among the ones shown at first, whatever else is hers:
 * they take the place of a second article on a subject already there.
 */
function withWarnings(items: Article[]): Article[] {
  const first = items.slice(0, READING_FIRST);
  const rest = items.slice(READING_FIRST);
  for (const warning of rest.filter((a) => a.pinned)) {
    const others = first.filter((a) => !a.pinned);
    const again = others.filter((a) => a.subject && others.find((b) => b.subject === a.subject) !== a);
    const out = again[again.length - 1] ?? others[others.length - 1];
    first.splice(first.indexOf(out), 1);
    first.push(warning);
    rest.splice(rest.indexOf(warning), 1);
    rest.unshift(out);
  }
  return [...first, ...rest];
}

/**
 * The reading for one mother: her stage, her week, and what her own readings,
 * logs and symptoms point to (`interests`, from newsModel.interestsOf).
 */
export function readingFor(stage: LifeStage, week: number | null, interests: NewsSubject[] = []): { heading: ReadingHeading; items: Article[] } {
  // a gestational week means something only while she is expecting
  const now = stage === 'pregnant' && week ? Math.min(42, week) : null;
  const items = withWarnings(ARTICLES
    .filter((a) => a.stages.includes(stage))
    .filter((a) => !a.onlyHers || (a.subject && interests.includes(a.subject)))
    .filter((a) => {
      if (stage !== 'pregnant' || !a.weeks) return true;
      return now ? now >= a.weeks[0] && now <= a.weeks[1]
        : Boolean(a.undated || (a.subject && interests.includes(a.subject)));
    })
    .map((article, order) => ({ article, order, w: weight(article, now, interests) }))
    .sort((a, b) => b.w - a.w || a.order - b.order)
    .map((r) => r.article));
  const heading = stage === 'pregnant' ? (now ? 'week' : 'undated') : stage === 'new-mother' ? 'newMother' : stage;
  return { heading, items };
}

const texts: Partial<Record<ReadingLang, Promise<Record<string, ArticleText>>>> = {};
/** The words of every article in one language, fetched once and only when needed. */
export function articleTexts(lang: ReadingLang): Promise<Record<string, ArticleText>> {
  texts[lang] ??= (lang === 'bn' ? import('@/data/articles/bn') : import('@/data/articles/en'))
    .then((m) => m.default)
    // no connection: the next try starts again
    .catch((err) => { delete texts[lang]; throw err; });
  return texts[lang]!;
}

/* --------------------------------------------------------------------- news */

const NEWS: Record<LifeStage, NewsItem[]> = {
  loss: [
    { id: 'l-miscarriage', kind: 'guidance', category: 'Recovery', ago: 'Guidance', source: 'NHS', image: 'recovery',
      url: 'https://www.nhs.uk/conditions/miscarriage/',
      title: 'After a miscarriage: what is usual and what is not',
      summary: 'What to expect from your body, when to be seen, and where support is found.' },
    { id: 'l-stillbirth', kind: 'guidance', category: 'Support', ago: 'Guidance', source: 'NHS', image: 'mind',
      url: 'https://www.nhs.uk/conditions/stillbirth/',
      title: 'After a stillbirth: the first days, and the tests you can ask for',
      summary: 'Your choices, what the tests can show, and who can help.' },
    { id: 'l-grief', kind: 'guidance', category: 'Grief', ago: 'Guidance', source: 'NHS', image: 'mind',
      url: 'https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/grief-bereavement-loss/',
      title: 'Grief, and when to ask for help with it',
      summary: 'How grief can feel in the body and the mind, and what helps.' },
  ],

  pregnant: [
    { id: 'n-sleep', kind: 'guidance', category: 'Safer sleep', ago: '2h', source: 'Tommy’s', image: 'sleep',
      url: 'https://www.tommys.org/pregnancy-information',
      title: 'Side-sleeping from 28 weeks: what the evidence now says',
      summary: 'Left or right both work — what matters is the position you fall asleep in, not the one you wake in.',
      match: { symptoms: ['Poor sleep', 'Back ache'], weeks: [24, 42] } },
    { id: 'n-bp', kind: 'guidance', category: 'Blood pressure', ago: '5h', source: 'NICE Guidance', image: 'bp',
      url: 'https://www.nice.org.uk/guidance/ng133',
      title: 'Why blood pressure is checked at every visit after week 24',
      summary: 'Rising readings are the earliest measurable sign of pre-eclampsia, often weeks before symptoms appear.',
      match: { symptoms: ['Headache', 'Severe headache', 'Swelling', 'Blurred vision'], weeks: [20, 42] } },
    { id: 'n-preeclampsia', kind: 'guidance', category: 'Pre-eclampsia', ago: '9h', source: 'NHS', image: 'bp',
      url: 'https://www.nhs.uk/conditions/pre-eclampsia/',
      title: 'Three symptoms that should never wait until morning',
      summary: 'A severe headache, vision changes, or sudden swelling of the face and hands together need same-day review.',
      match: { symptoms: ['Severe headache', 'Blurred vision', 'Swelling'], weeks: [20, 42] } },
    { id: 'n-iron', kind: 'habit', category: 'Nutrition', ago: '1d', source: 'NHS', image: 'nutrition',
      url: 'https://www.nhs.uk/conditions/iron-deficiency-anaemia/',
      title: 'Vitamin C alongside iron: the timing that changes absorption',
      summary: 'Tannins in tea and coffee bind iron. An hour either side of the tablet, with juice, does far more than the dose itself.',
      match: { symptoms: ['Fatigue', 'Dizziness', 'Shortness of breath'] } },
    { id: 'n-heartburn', kind: 'qa', category: 'Q&A', ago: '1d', source: 'Ask your doctor', image: 'nutrition',
      url: 'https://www.nhs.uk/conditions/heartburn-and-acid-reflux/',
      title: '“Heartburn every night — is anything safe to take?”',
      summary: 'Smaller evening meals and raising the head of the bed come first; some antacids are fine, but check the brand.',
      match: { symptoms: ['Heartburn', 'Nausea', 'Vomiting'] } },
    { id: 'n-movement', kind: 'guidance', category: 'Movement', ago: '1d', source: 'Tommy’s', image: 'movement',
      url: 'https://www.tommys.org/pregnancy-information',
      title: 'Movement patterns, not kick counts, are the signal to watch',
      summary: 'There is no magic number. A change from your baby’s own usual pattern is what needs a call the same day.',
      match: { symptoms: ['Reduced movement'], weeks: [24, 42] } },
    { id: 'n-glucose', kind: 'research', category: 'Screening', ago: '2d', source: 'Diabetes Research', image: 'screening',
      url: 'https://www.nhs.uk/conditions/gestational-diabetes/',
      title: 'Screening at 24 weeks picks up more cases than at 28',
      summary: 'Earlier testing gave four extra weeks of dietary management in a cohort of 2,100 pregnancies.',
      match: { weeks: [20, 30] } },
    { id: 'n-whooping', kind: 'guidance', category: 'Vaccines', ago: '2d', source: 'National Immunisation', image: 'vaccine',
      url: 'https://www.nhs.uk/conditions/whooping-cough/',
      title: 'Whooping cough vaccine window widened to weeks 16–32',
      summary: 'Earlier vaccination gives antibodies more time to cross the placenta before birth.',
      match: { weeks: [16, 32] } },
    { id: 'n-rh', kind: 'guidance', category: 'Blood type', ago: '3d', source: 'NHS', image: 'clinic',
      url: 'https://www.nhs.uk/conditions/rhesus-disease/',
      title: 'Anti-D at 28 weeks: what Rh negative mothers need to know',
      summary: 'One routine injection prevents your immune system reacting to a Rh positive baby in this or a later pregnancy.',
      match: { flags: ['rh-negative'], weeks: [20, 36] } },
    { id: 'n-exercise', kind: 'qa', category: 'Q&A', ago: '3d', source: 'Ask a physiotherapist', image: 'exercise',
      url: 'https://www.nhs.uk/live-well/exercise/',
      title: '“Can I keep exercising in the third trimester?”',
      summary: 'For most people yes — the marker is being able to hold a conversation. Contact sports and lying flat are the exceptions.',
      match: { symptoms: ['Back ache', 'Cramps', 'Constipation'], weeks: [12, 42] } },
    { id: 'n-hydration', kind: 'research', category: 'Research', ago: '4d', source: 'Maternal Medicine Review', image: 'hydration',
      url: 'https://www.who.int/health-topics/maternal-health',
      title: 'Hydration linked to amniotic fluid volume in the third trimester',
      summary: 'An observational study of 1,400 pregnancies found measurable differences in fluid index across hydration quartiles.',
      match: { flags: ['low-hydration'], symptoms: ['Headache', 'Cramps', 'Dizziness'], weeks: [26, 42] } },
    { id: 'n-mind', kind: 'guidance', category: 'Mental health', ago: '4d', source: 'Perinatal Mental Health', image: 'mind',
      url: 'https://www.nhs.uk/mental-health/',
      title: 'Antenatal anxiety is as common as postnatal — and as treatable',
      summary: 'Roughly one in ten mothers meets the threshold before birth. Talking therapies are offered on the same pathway.',
      match: { symptoms: ['Anxiety', 'Low mood', 'Poor sleep'] } },
    { id: 'n-constipation', kind: 'habit', category: 'Digestion', ago: '5d', source: 'NHS', image: 'nutrition',
      url: 'https://www.nhs.uk/conditions/constipation/',
      title: 'Untangling constipation from your iron tablets',
      summary: 'Fibre without extra fluid makes it worse. The order you change things in matters more than any one change.',
      match: { symptoms: ['Constipation', 'Abdominal pain'] } },
    { id: 'n-birth', kind: 'guidance', category: 'Birth prep', ago: '6d', source: 'NHS', image: 'clinic',
      url: 'https://www.nhs.uk/pregnancy/labour-and-birth/',
      title: 'Writing a birth plan that survives contact with labour',
      summary: 'Preferences ranked rather than listed, so your team knows what to protect when circumstances change.',
      match: { weeks: [28, 42] } },
    { id: 'n-age', kind: 'research', category: 'Research', ago: '1w', source: 'ACOG', image: 'clinic',
      url: 'https://www.acog.org/womens-health',
      title: 'Care pathways updated for mothers over 35',
      summary: 'Additional growth scans in the third trimester, with earlier discussion of timing of birth.',
      match: { flags: ['older-mother'] } },
  ],

  'new-mother': [
    { id: 'm-sleep', kind: 'guidance', category: 'Safe sleep', ago: '4h', source: 'Lullaby Trust', image: 'sleep',
      url: 'https://www.lullabytrust.org.uk/safer-sleep-advice/',
      title: 'Room-sharing reaffirmed for the first six months',
      summary: 'Baby in their own cot, in your room, remains the recommendation for day and night sleep.',
      match: { symptoms: ['Poor sleep', 'Fatigue'] } },
    { id: 'm-feed', kind: 'qa', category: 'Q&A', ago: '1d', source: 'Ask your doctor', image: 'feeding',
      url: 'https://www.nhs.uk/conditions/baby/breastfeeding-and-bottle-feeding/',
      title: '“How do I know my baby is getting enough milk?”',
      summary: 'Nappy output, weight trend and alertness tell you far more than time spent at the breast.' },
    { id: 'm-mood', kind: 'guidance', category: 'Mental health', ago: '1d', source: 'NHS', image: 'mind',
      url: 'https://www.nhs.uk/mental-health/',
      title: 'Low mood after two weeks is not the baby blues',
      summary: 'Postnatal depression affects around one in ten mothers and responds well to early treatment.',
      match: { symptoms: ['Low mood', 'Anxiety', 'Fatigue'] } },
    { id: 'm-recovery', kind: 'habit', category: 'Recovery', ago: '2d', source: 'Maternal Medicine Review', image: 'recovery',
      url: 'https://www.nhs.uk/live-well/exercise/',
      title: 'Short daily walks shorten postnatal recovery time',
      summary: 'Ten minutes outdoors most days was associated with better mood scores at the six-week check.',
      match: { symptoms: ['Fatigue', 'Back ache'] } },
    { id: 'm-jaundice', kind: 'guidance', category: 'Newborn', ago: '3d', source: 'NHS', image: 'clinic',
      url: 'https://www.nhs.uk/conditions/jaundice-newborn/',
      title: 'Newborn jaundice: when yellow needs a phone call',
      summary: 'Common and usually harmless in the first week — but appearing in the first 24 hours is always urgent.' },
    { id: 'm-colic', kind: 'qa', category: 'Q&A', ago: '4d', source: 'Ask a health visitor', image: 'child',
      url: 'https://www.nhs.uk/conditions/colic/',
      title: '“Why does my baby cry every evening?”',
      summary: 'Evening clustering peaks around six weeks and eases by four months. It is not a feeding failure.' },
    { id: 'm-vax', kind: 'guidance', category: 'Immunisation', ago: '5d', source: 'National Immunisation', image: 'vaccine',
      url: 'https://www.nhs.uk/conditions/vaccinations/',
      title: 'The eight-week immunisations, explained before you go',
      summary: 'Three injections in one visit. Knowing the order and the aftercare makes the appointment much easier.' },
    { id: 'm-check', kind: 'guidance', category: 'Your health', ago: '1w', source: 'NHS', image: 'bp',
      url: 'https://www.nhs.uk/conditions/baby/',
      title: 'The six-week check is for you as well as the baby',
      summary: 'Blood pressure, healing, contraception and mood are all on the list — bring your own questions.' },
  ],

  planning: [
    { id: 'p-folic', kind: 'guidance', category: 'Preconception', ago: '5h', source: 'Public Health', image: 'nutrition',
      url: 'https://www.nhs.uk/conditions/vitamins-and-minerals/vitamin-b/',
      title: 'Folic acid recommended three months before conception',
      summary: 'The neural tube closes before most people know they are pregnant, so stores need to be adequate already.' },
    { id: 'p-help', kind: 'qa', category: 'Q&A', ago: '1d', source: 'Ask a fertility nurse', image: 'clinic',
      url: 'https://www.nhs.uk/conditions/infertility/',
      title: '“How long is normal before seeking help?”',
      summary: 'Twelve months under 35, six months over 35 — sooner if your cycles are irregular.' },
    { id: 'p-cycle', kind: 'research', category: 'Cycles', ago: '2d', source: 'Maternal Medicine Review', image: 'fertility',
      url: 'https://www.nhs.uk/pregnancy/trying-for-a-baby/',
      title: 'Cervical mucus outperformed app predictions in a 900-cycle study',
      summary: 'Calendar-based apps misplaced the fertile window in a third of cycles longer or shorter than average.' },
    { id: 'p-sleep', kind: 'habit', category: 'Habits', ago: '3d', source: 'Maternal Medicine Review', image: 'sleep',
      url: 'https://www.nhs.uk/live-well/sleep-and-tiredness/',
      title: 'Sleep regularity is emerging as a fertility factor',
      summary: 'Consistent sleep and wake times correlate with more regular ovulation in early findings.',
      match: { symptoms: ['Poor sleep', 'Fatigue'] } },
    { id: 'p-rubella', kind: 'guidance', category: 'Immunisation', ago: '4d', source: 'National Immunisation', image: 'vaccine',
      url: 'https://www.nhs.uk/conditions/vaccinations/',
      title: 'Check your rubella immunity before you start trying',
      summary: 'The MMR vaccine cannot be given in pregnancy, so the gap has to be closed beforehand.' },
    { id: 'p-weight', kind: 'guidance', category: 'Health', ago: '5d', source: 'NHS', image: 'recovery',
      url: 'https://www.nhs.uk/live-well/healthy-weight/',
      title: 'Why weight is discussed at the preconception appointment',
      summary: 'It affects ovulation, medication doses and screening accuracy — not a judgement, a set of adjustments.' },
    { id: 'p-alcohol', kind: 'habit', category: 'Habits', ago: '1w', source: 'NHS', image: 'nutrition',
      url: 'https://www.nhs.uk/live-well/alcohol-advice/',
      title: 'Caffeine and alcohol in the trying-to-conceive window',
      summary: 'Guidance applies from the point you start trying, because the first weeks pass before a test turns positive.' },
  ],

  parent: [
    { id: 'k-booster', kind: 'guidance', category: 'Immunisation', ago: '8h', source: 'National Immunisation', image: 'vaccine',
      url: 'https://www.nhs.uk/conditions/vaccinations/',
      title: 'Preschool booster reminder window opens',
      summary: 'The 3-years-4-months booster is due — clinics are reporting a backlog, so book early.' },
    { id: 'k-fever', kind: 'qa', category: 'Q&A', ago: '1d', source: 'Ask a paediatric nurse', image: 'clinic',
      url: 'https://www.nhs.uk/conditions/fever-in-children/',
      title: '“When should I worry about a fever?”',
      summary: 'Age matters more than the number. Under three months, any fever needs same-day review.',
      match: { symptoms: ['Fever'] } },
    { id: 'k-sleep', kind: 'guidance', category: 'Sleep', ago: '2d', source: 'NHS', image: 'sleep',
      url: 'https://www.nhs.uk/live-well/sleep-and-tiredness/',
      title: 'Most bedtime battles are a schedule problem, not behaviour',
      summary: 'An overtired child produces more cortisol, which makes falling asleep harder — the opposite of what tiredness suggests.',
      match: { symptoms: ['Poor sleep', 'Fatigue'] } },
    { id: 'k-reading', kind: 'habit', category: 'Development', ago: '3d', source: 'Maternal Medicine Review', image: 'child',
      url: 'https://www.nhs.uk/conditions/baby/babys-development/',
      title: 'Shared reading at bedtime linked to larger vocabulary at four',
      summary: 'Even ten minutes nightly showed measurable differences against matched controls.' },
    { id: 'k-food', kind: 'habit', category: 'Feeding', ago: '4d', source: 'NHS', image: 'nutrition',
      url: 'https://www.nhs.uk/conditions/baby/',
      title: 'Fussy eating peaks at two and is usually a phase',
      summary: 'Repeated neutral exposure beats persuasion. Counting intake across a week, not a meal, is more useful.' },
    { id: 'k-screen', kind: 'research', category: 'Research', ago: '5d', source: 'Maternal Medicine Review', image: 'mind',
      url: 'https://www.nhs.uk/conditions/baby/babys-development/',
      title: 'Screen time findings depend on what it replaces',
      summary: 'Displaced conversation, not the screen itself, accounted for most of the language difference.' },
    { id: 'k-teeth', kind: 'guidance', category: 'Dental', ago: '1w', source: 'NHS', image: 'clinic',
      url: 'https://www.nhs.uk/live-well/dental-health/',
      title: 'First dental visit is due by the first birthday',
      summary: 'Earlier than most parents expect, and free — it is about habits and fluoride advice, not treatment.' },
  ],
};

/** What we know about the mother, used to rank the feed. */
export interface NewsContext {
  /** symptom labels currently in her journal */
  symptoms?: string[];
  week?: number;
  age?: number;
  bloodGroup?: string;
  /** true when today's water intake is below target */
  lowHydration?: boolean;
}

export interface LiveNewsArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string;
  image: string | null;
  provider: string;
  reason?: 'logs' | 'week' | 'stage';
  /** the group of hers it came from; none means her stage in general */
  group?: NewsGroup;
}

export interface RankedNews extends NewsItem {
  /** why this surfaced — shown on the card when it is a personal match */
  reason?: string;
}

const lower = (s: string) => s.trim().toLowerCase();

/**
 * Ranks the stage's stories against what this mother has actually logged, so
 * the feed leads with what applies to her rather than a fixed editorial order.
 * Everything still appears — matching only changes the order and adds a reason.
 */
export function newsFor(stage: LifeStage, ctx: NewsContext = {}): RankedNews[] {
  const logged = new Set((ctx.symptoms ?? []).map(lower));
  const flags = new Set<NewsFlag>();
  if (ctx.bloodGroup?.trim().endsWith('-')) flags.add('rh-negative');
  if ((ctx.age ?? 0) >= 35) flags.add('older-mother');
  if (ctx.lowHydration) flags.add('low-hydration');

  return NEWS[stage]
    .map((item, order) => {
      const m = item.match;
      let score = 0;
      let reason: string | undefined;

      const hits = (m?.symptoms ?? []).filter((s) => logged.has(lower(s)));
      if (hits.length) {
        score += 6 * hits.length;
        reason = `You logged ${hits.slice(0, 2).map(lower).join(' and ')}`;
      }

      const flagHit = (m?.flags ?? []).find((f) => flags.has(f));
      if (flagHit) {
        score += 5;
        if (!reason) {
          reason = flagHit === 'rh-negative' ? `You are ${ctx.bloodGroup} — Rh negative`
            : flagHit === 'older-mother' ? 'Guidance for mothers over 35'
            : 'Your water intake is below target';
        }
      }

      // written for a condition she does not have — keep it available, but never
      // let a week match float it above stories that do apply to her
      const misapplied = Boolean(m?.flags?.length) && !flagHit && !hits.length;
      if (misapplied) score -= 4;

      if (!misapplied && m?.weeks && ctx.week && ctx.week >= m.weeks[0] && ctx.week <= m.weeks[1]) {
        score += 3;
        if (!reason) reason = `Relevant at week ${ctx.week}`;
      }

      return { item: { ...item, reason }, score, order };
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((r) => r.item);
}

/**
 * A drawn thumbnail for an external story, picked from its headline: shown
 * when our server has no picture of the publisher's for it.
 */
const SCENE_WORDS: [NewsImage, RegExp][] = [
  ['vaccine', /vaccin|immuni[sz]|টিকা/],
  ['bp', /blood pressure|hypertens|preeclampsia|রক্তচাপ/],
  ['nutrition', /nutrition|diet|anemi|iron|food|পুষ্টি|খাবার/],
  ['sleep', /sleep|insomnia|ঘুম/],
  ['mind', /mental|depress|anxiety|stress|মানসিক|বিষণ্ন/],
  ['hydration', /hydrat|water|heat|পানি/],
  ['feeding', /breastfeed|breast milk|বুকের দুধ/],
  ['exercise', /exercise|yoga|walk|ব্যায়াম/],
  ['fertility', /fertility|preconception|ivf|প্রজনন/],
  ['recovery', /postpartum|after birth|প্রসব-পরবর্তী/],
  ['child', /child|infant|newborn|baby|শিশু|নবজাতক/],
  ['screening', /screen|test|scan|ultrasound|পরীক্ষা/],
];

export function newsSceneFor(text: string): NewsImage {
  const t = text.toLowerCase();
  return SCENE_WORDS.find(([, re]) => re.test(t))?.[0] ?? 'clinic';
}

/**
 * Personalizes externally sourced stories in the browser. Only broad stage and
 * language search topics go to news providers; private profile/log signals are
 * compared locally against the returned headline and description.
 */
export function rankLiveNews(articles: LiveNewsArticle[], ctx: NewsContext = {}): LiveNewsArticle[] {
  const haystack = (article: LiveNewsArticle) => `${article.title} ${article.summary}`.toLowerCase();
  const symptomTerms = (ctx.symptoms ?? []).flatMap((s) => {
    const normalized = lower(s);
    const aliases: Record<string, string[]> = {
      'poor sleep': ['sleep', 'insomnia', 'ঘুম'],
      'back ache': ['back pain', 'back ache', 'পিঠে ব্যথা'],
      headache: ['headache', 'preeclampsia', 'blood pressure', 'মাথাব্যথা', 'রক্তচাপ'],
      'severe headache': ['severe headache', 'preeclampsia', 'মাথাব্যথা'],
      fatigue: ['fatigue', 'anemia', 'iron', 'ক্লান্তি', 'রক্তস্বল্পতা'],
      dizziness: ['dizziness', 'dehydration', 'রক্তচাপ'],
      'low mood': ['postpartum depression', 'depression', 'mental health', 'বিষণ্নতা'],
      anxiety: ['anxiety', 'mental health', 'উদ্বেগ'],
      fever: ['fever', 'জ্বর'],
      'reduced movement': ['fetal movement', 'baby movement', 'নড়াচড়া'],
      heartburn: ['heartburn', 'reflux', 'অম্বল'],
    };
    return aliases[normalized] ?? [normalized];
  });

  return articles.map((article) => {
    const text = haystack(article);
    let score = 0;
    let reason: LiveNewsArticle['reason'];
    // the server chose it for a group from her own record
    if (article.group) score += 6;
    if (symptomTerms.some((term) => text.includes(term))) {
      score += 5;
      reason = 'logs';
    }
    if (ctx.week && new RegExp(`(?:weeks|week|সপ্তাহ)\\s*${ctx.week}(?:\\D|$)`, 'i').test(text)) {
      score += 4;
      reason ??= 'week';
    }
    if ((ctx.age ?? 0) >= 35 && /maternal age|older mother|age 35|over 35|advanced maternal|বয়স ৩৫/.test(text)) {
      score += 3;
      reason ??= 'stage';
    }
    if (ctx.bloodGroup?.trim().endsWith('-') && /rh negative|rhesus|anti-d|rh−|rh-/.test(text)) {
      score += 3;
      reason ??= 'stage';
    }
    if (ctx.lowHydration && /hydration|dehydrat|fluid intake|পানিশূন্যতা|পানি/.test(text)) {
      score += 3;
      reason ??= 'logs';
    }
    return { ...article, reason, score };
  })
    .sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .map(({ score: _score, ...article }) => article);
}

export const KIND_TINT: Record<NewsItem['kind'], string> = {
  qa: '#8b7bf3', habit: '#2fbf9b', research: '#3f66f0', guidance: '#fb7534',
};
