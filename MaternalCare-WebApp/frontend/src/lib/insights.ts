/**
 * The three suggestion panels under "Health monitor & predictions":
 * one about her, one about the baby or child (or her preparation, when she
 * is planning), and "Good to know" for where she is right now.
 *
 * These used to be written for one woman: about 30 weeks pregnant. A mother of
 * a two-year-old was told to start side-sleeping and that her zero kicks
 * meant "seek review the same day"; a woman at week 9 was told iron demand
 * "peaks next". Every panel here is decided by her life stage first, then by
 * the week of the pregnancy or the age of the child, then by what she has
 * logged and told us.
 *
 * Rules only, and instant: they run on every keystroke of a log and work
 * offline. The AI layer (MedGemma suggestions, Infermedica triage) is added
 * on top by the server, labelled, and can never remove what is here — see
 * models/insightsAiModel.js.
 */
import type { Symptom } from '@/data/symptoms';
import { childUrgent } from '@/data/childSymptoms';
import type { HistoryLine, VitalAlert, WeightGain } from '@/data/records';
import type { LifeStage } from '@/lib/api';
import { kickStatus, moodTone, stageFor, usualSleep, WATER_GOAL, type Tone } from '@/lib/health';
import { assessChild } from '@/lib/person';
import { atLeast, conditionsIn, rhNegative, urgency } from '@clinical';

export type InsightSource = 'rules' | 'medgemma' | 'infermedica';

export interface PanelInsight {
  title: string;
  detail: string;
  tone: Tone;
  source?: InsightSource;
}

export interface Panel {
  title: string;
  /** a line under the title saying what the panel is based on */
  subtitle?: string;
  items: PanelInsight[];
}

export interface InsightPanels {
  you: Panel;
  /** the baby, the child, or her preparation for a pregnancy; null when there is no one else */
  other: (Panel & { kind: 'baby' | 'child' | 'prep' }) | null;
  goodToKnow: Panel;
}

export interface InsightInput {
  stage: LifeStage;
  /** as she gave it: 'O−', 'Not sure' or nothing */
  bloodGroup?: string;
  /** pregnancy week, or null when there is no pregnancy on record */
  week: number | null;
  /** the server's sentence about this week of development, when pregnant */
  weekNote?: string | null;
  /** null for each of these: not logged today, so nothing is said about it */
  water: number | null;
  kicks: number | null;
  moodName: string | null;
  symptoms: Symptom[];
  childSymptoms: Symptom[];
  /** her mean logged sleep; undefined when she has logged none */
  sleepAvg?: number;
  child?: {
    name?: string;
    ageMonths: number;
    feeding?: string | null;
    delivery?: string | null;
  } | null;
  childToday?: { feeds?: number | null; sleepHours?: number | null };
  age?: number | null;
  conditions?: string;
  history?: HistoryLine[];
  vitalAlerts?: VitalAlert[];
  weightGain?: WeightGain | null;
}

/* ------------------------------------------------------------ helpers */

const answer = (history: HistoryLine[] | undefined, id: string) =>
  history?.find((h) => h.id === id)?.value ?? null;

const has = (symptoms: Symptom[], ...names: string[]) =>
  symptoms.some((s) => names.includes(s.name));

const isSevere = (a: VitalAlert) => a.level === 'emergency' || a.level === 'critical';

/** "3 weeks", "5 months", "2 years" — the way a parent says it. */
function ageWords(months: number): string {
  if (months < 2) {
    const weeks = Math.max(0, Math.round(months * 4.35));
    return weeks === 1 ? '1 week' : `${weeks} weeks`;
  }
  if (months < 24) return `${months} months`;
  const years = Math.floor(months / 12);
  return years === 1 ? '1 year' : `${years} years`;
}

/* ------------------------------------------------------- about her */

function youPanel(i: InsightInput): Panel {
  const items: PanelInsight[] = [];
  const pregnant = i.stage === 'pregnant' && i.week !== null;
  const newMother = i.stage === 'new-mother';
  const breastfeeding = newMother && /breast|mixed/i.test(i.child?.feeding ?? '');
  const hydration = i.water === null ? null : Math.round((i.water / WATER_GOAL) * 100);
  const mood = i.moodName === null ? null : moodTone(i.moodName);
  const loss = i.stage === 'loss';
  const longest = i.symptoms.reduce((m, s) => Math.max(m, s.daysPresent), 0);
  const alerts = i.vitalAlerts ?? [];

  // readings first: the numbers that change what she should do today
  for (const a of alerts) {
    items.push({
      tone: isSevere(a) ? 'danger' : 'warn',
      title: `${a.metric}: ${a.value}`,
      detail: a.message ?? 'Outside the usual range. Measure again after sitting quietly for five minutes, and show it to your clinician.',
    });
  }

  if (hydration === null) {
    // nothing logged, nothing to say
  } else if (hydration < 60) {
    items.push({
      tone: 'warn',
      title: breastfeeding ? 'Low fluids can affect milk supply' : 'You are behind on fluids',
      detail: breastfeeding
        ? 'Breastfeeding uses a lot of fluid. Keep a glass beside you at every feed.'
        : pregnant
          ? 'Your blood volume rises by almost half in pregnancy, and low fluids show up as headaches, cramps and constipation. Aim for a glass every waking hour.'
          : 'Low fluids show up first as headaches, tiredness and poor concentration. A glass with every meal and between them is enough for most days.',
    });
  } else {
    items.push({
      tone: 'good',
      title: 'Hydration on track',
      detail: breastfeeding
        ? 'Good fluid intake keeps your energy up through frequent feeds.'
        : pregnant
          ? 'Good fluid intake supports your blood volume, digestion and energy.'
          : 'Good fluid intake supports energy, concentration and digestion.',
    });
  }

  if (mood === null) {
    // she has not said
  } else if (loss) {
    items.push({
      tone: mood === 'good' ? 'good' : 'info',
      title: 'However today feels is allowed',
      detail: 'Grief comes in waves, and there is no right length for it. If most days feel hopeless after two weeks, or you think of harming yourself, tell someone today: 09612-119911 listens, and it is free to say how bad it is.',
    });
  } else if (newMother && (mood === 'warn' || mood === 'danger')) {
    items.push({
      tone: 'warn',
      title: 'Feeling low after a birth is common, but don’t ignore it',
      detail: 'Tearful, anxious days in the first two weeks are the “baby blues”. If it lasts longer than two weeks, or you feel hopeless or unable to cope, tell your clinician. Postnatal depression is common and treatable.',
    });
  } else if (mood === 'warn' || mood === 'danger') {
    items.push({
      tone: 'warn',
      title: 'A heavy emotional load',
      detail: `Feeling ${i.moodName!.toLowerCase()} affects sleep, appetite and blood pressure. Talk to someone you trust, and tell your clinician if it lasts more than two weeks.`,
    });
  } else {
    items.push({ tone: 'good', title: 'Mood steady', detail: 'A settled mood supports better sleep and healthier blood pressure.' });
  }

  // sleep: only when she has logged nights, and judged by what is realistic at her stage
  if (typeof i.sleepAvg === 'number' && Number.isFinite(i.sleepAvg)) {
    if (newMother && i.sleepAvg < 7) {
      items.push({
        tone: 'info',
        title: 'Broken sleep is expected right now',
        detail: 'Rest when your baby sleeps, and let someone else take one feed or settling if they can. Tell your clinician if you can’t sleep even when you have the chance.',
      });
    } else if (i.sleepAvg < 7) {
      items.push({
        tone: 'warn',
        title: `Averaging ${i.sleepAvg.toFixed(1)} h of sleep`,
        detail: pregnant
          ? 'Short sleep in pregnancy is linked to higher blood pressure and daytime fatigue. A pillow between your knees or a short afternoon rest can help.'
          : 'Regularly under 7 hours raises blood pressure and makes stress harder to handle. A fixed bedtime helps more than catching up at weekends.',
      });
    }
  }

  if (pregnant && i.weightGain && i.weightGain.status !== 'on-track') {
    items.push({
      tone: 'info',
      title: i.weightGain.status === 'above' ? 'Weight gain above the usual range' : 'Weight gain below the usual range',
      detail: `${i.weightGain.gainedKg} kg so far. Expected by week ${i.weightGain.week} is ${i.weightGain.expected.low}–${i.weightGain.expected.high} kg for your starting BMI. Talk to your clinician before changing what you eat.`,
    });
  }

  if (loss && (typeof i.sleepAvg !== 'number' || i.sleepAvg < 7)) {
    items.push({
      tone: 'info',
      title: 'Rest without a reason',
      detail: 'Your body is recovering from a pregnancy whatever week it ended. Let other people cook, carry and answer the phone for a while.',
    });
  }

  if (longest >= 7) {
    items.push({
      tone: 'warn',
      title: 'A symptom is not going away',
      detail: `Something has been there for ${longest} days. Symptoms that last this long are the ones most worth raising with your clinician.`,
    });
  }
  if (has(i.symptoms, 'Heartburn', 'Nausea')) {
    items.push({
      tone: 'info',
      title: 'Digestive symptoms',
      detail: 'Smaller, more frequent meals and staying upright for an hour after eating usually ease this.',
    });
  }

  if (newMother && /c-?section|caesarean/i.test(i.child?.delivery ?? '') && (i.child?.ageMonths ?? 99) < 2) {
    items.push({
      tone: 'info',
      title: 'Healing after a caesarean',
      detail: 'Avoid lifting anything heavier than your baby for about six weeks. Redness, discharge or increasing pain around the wound should be checked the same day.',
    });
  }

  if (!items.length) {
    items.push({ tone: 'info', title: 'Log a day to see suggestions here', detail: 'Water, sleep, mood, readings and symptoms you log turn into suggestions in this panel.' });
  }

  // "First pregnancy" is typed in the same box and is not an illness; and what
  // the library marks private is not named on a page anyone can see
  const named = (i.conditions ?? '').split(/[,;\n]/).map((c) => c.trim())
    .filter((c) => c && !/^(none|no|nil|n\/a|first pregnancy|healthy|no .*)$/i.test(c) && !conditionsIn(c).some((x) => x.private));
  if ((pregnant || i.stage === 'planning') && named.length) {
    items.push({
      tone: 'info',
      title: 'Your ongoing conditions',
      detail: `You listed: ${named.join(', ')}. Conditions like these can need closer monitoring ${pregnant ? 'in pregnancy' : 'before and during a pregnancy'}, so keep each clinician informed.`,
    });
  }

  const title = pregnant ? 'Effect on you' : loss ? 'Looking after you' : newMother ? 'Your recovery' : 'Your health';
  return { title, subtitle: 'From what you logged and told us', items };
}

/* ----------------------------------------- the baby, the child, or prep */

function babyInPregnancy(i: InsightInput): Panel & { kind: 'baby' } {
  const week = i.week ?? 0;
  const items: PanelInsight[] = [];

  if (week >= 24) {
    const k = kickStatus(i.kicks, week);
    items.push({
      tone: k.tone,
      title: i.kicks === null ? 'Your baby’s movements' : i.kicks === 0 ? 'No movement felt today' : `${i.kicks} movements today`,
      detail: k.text,
    });
  } else if (week >= 16) {
    items.push({
      tone: 'info',
      title: 'First movements are on their way',
      detail: 'Most people first feel flutters between 16 and 24 weeks, earlier in a second pregnancy. You don’t need to count them yet.',
    });
  }

  if (i.water !== null && i.water < WATER_GOAL * 0.6) {
    items.push({
      tone: 'warn',
      title: 'Your fluids help your baby too',
      detail: 'Dehydration can lower the amniotic fluid that cushions your baby and helps the lungs develop.',
    });
  }
  if (i.moodName && /warn|danger/.test(moodTone(i.moodName))) {
    items.push({
      tone: 'info',
      title: 'Support helps you both',
      detail: 'Long-running stress in pregnancy is linked to changes in a baby’s heart-rate patterns. Rest and support are good for both of you.',
    });
  }
  if (i.weekNote) items.push({ tone: 'good', title: `Week ${week}`, detail: i.weekNote });
  if (week < 13) {
    items.push({
      tone: 'info',
      title: 'Your baby’s organs are forming',
      detail: 'This is when the heart, brain and spine take shape. What protects them most: folic acid every day, no smoking or alcohol, and asking a clinician before taking any new medicine.',
    });
  }

  return { kind: 'baby', title: 'Effect on baby', subtitle: `Week ${week} and today’s logs`, items };
}

function childPanel(i: InsightInput): (Panel & { kind: 'baby' | 'child' }) | null {
  const kind = i.stage === 'new-mother' ? 'baby' : 'child';
  if (!i.child) {
    return {
      kind,
      title: kind === 'baby' ? 'Your baby' : 'Your child',
      items: [{
        tone: 'info',
        title: `Add your ${kind}’s details`,
        detail: `With a date of birth we can tailor feeding, sleep and development suggestions to their age.`,
      }],
    };
  }

  const { ageMonths } = i.child;
  const who = i.child.name?.trim() || `your ${kind}`;
  const items: PanelInsight[] = [];

  // their urgent symptoms first: age decides how serious a fever is
  for (const s of i.childSymptoms.filter((x) => childUrgent(x, ageMonths))) {
    const { urgency: level } = assessChild({ ageMonths, symptoms: [s] });
    const act = urgency(level, 'en');
    items.push({
      tone: 'danger',
      title: `${s.name}: ${act.label.toLowerCase()}`,
      detail: ageMonths < 3 ? `${act.text} In a baby this young it is treated as urgent, however well they seem.` : act.text,
    });
  }
  // the rest: what needs a visit this week, then what is only dragging on
  const quiet = i.childSymptoms.filter((x) => !childUrgent(x, ageMonths));
  for (const s of quiet) {
    const { urgency: level } = assessChild({ ageMonths, symptoms: [s] });
    if (atLeast(level, 'soon')) {
      const act = urgency(level, 'en');
      items.push({ tone: 'warn', title: `${s.name}: ${act.label.toLowerCase()}`, detail: act.text });
    } else if (stageFor(s.daysPresent) !== 'new') {
      items.push({
        tone: 'warn',
        title: `${s.name}: day ${s.daysPresent}`,
        detail: 'Not clearing up by itself. Raise it at their next check, or sooner if they stop feeding well or seem unwell.',
      });
    }
  }

  const feeds = i.childToday?.feeds;
  if (ageMonths < 6 && typeof feeds === 'number' && feeds > 0) {
    items.push(feeds < 6
      ? { tone: 'info', title: `${feeds} feeds so far today`, detail: 'Newborns usually feed 8–12 times in 24 hours. Offer more often. Fewer than six wet nappies a day after the first week, or a baby who will not feed, needs to be seen today.' }
      : { tone: 'good', title: `${feeds} feeds today`, detail: 'In the usual range for this age. Wet nappies are the best day-to-day sign that feeding is going well.' });
  }

  const sleep = i.childToday?.sleepHours;
  if (typeof sleep === 'number' && sleep > 0) {
    // NSF / AAP ranges, naps included
    const [lo, hi] = usualSleep(ageMonths);
    items.push(sleep < lo - 2
      ? { tone: 'info', title: `${sleep} h of sleep so far`, detail: `Children of ${ageWords(ageMonths)} usually need ${lo}–${hi} hours including naps. One short day is fine. Mention it if it keeps happening.` }
      : { tone: 'good', title: `${sleep} h of sleep`, detail: `Close to the ${lo}–${hi} hours usual at ${ageWords(ageMonths)}.` });
  }

  if (!items.length) {
    items.push({
      tone: 'info',
      title: 'Log a day to see suggestions here',
      detail: kind === 'baby'
        ? 'Feeds, sleep and any symptoms you log for your baby turn into suggestions in this panel.'
        : 'Sleep and any symptoms you log for your child turn into suggestions in this panel.',
    });
  }

  return {
    kind,
    title: kind === 'baby' ? 'Your baby' : 'Your child',
    subtitle: `${who === `your ${kind}` ? 'At' : `${who} at`} ${ageWords(ageMonths)}`,
    items,
  };
}

function prepPanel(i: InsightInput): Panel & { kind: 'prep' } {
  const items: PanelInsight[] = [];
  const folic = answer(i.history, 'folic');
  const trying = answer(i.history, 'trying');
  const cycle = answer(i.history, 'cycle');

  if (/diabet|epilep|seizure|thalass|sickle/i.test(i.conditions ?? '')) {
    items.push({ tone: 'warn', title: 'Ask for your own folic acid dose', detail: 'With a condition you listed, a doctor may prescribe a stronger tablet than the usual 400 micrograms. Ask before you conceive.' });
  }
  if (folic === 'Yes') {
    items.push({ tone: 'good', title: 'Folic acid: keep going', detail: 'Keep taking it daily until week 12 of a pregnancy. It protects the baby’s spine and brain as they form.' });
  } else {
    items.push({ tone: 'warn', title: 'Start folic acid now', detail: 'A daily 400 microgram tablet from at least a month before conceiving lowers the risk of spinal and brain defects. Many pregnancies start before a test shows positive.' });
  }

  const olderThan35 = (i.age ?? 0) >= 35;
  if (trying === 'Over a year' || (olderThan35 && trying === '6–12 months')) {
    items.push({
      tone: 'warn',
      title: 'Worth seeing a clinician about fertility',
      detail: olderThan35
        ? 'From 35, it’s advised to seek help after six months of trying rather than twelve. Both partners can be checked.'
        : 'After a year of trying, a check for both partners is the usual next step. Many causes are simple to find.',
    });
  }
  if (cycle === 'Irregular') {
    items.push({ tone: 'info', title: 'Irregular cycles', detail: 'They make the fertile window harder to find and can point to treatable causes such as thyroid or PCOS. Worth mentioning at a pre-pregnancy check.' });
  }
  if (/diabet|hypertens|blood pressure|thyroid|epilep/i.test(i.conditions ?? '')) {
    items.push({ tone: 'warn', title: 'Plan medicines before conceiving', detail: 'Some medicines for long-term conditions need changing before a pregnancy. Don’t stop anything on your own. Ask your prescriber first.' });
  }

  return { kind: 'prep', title: 'Getting ready for pregnancy', subtitle: 'From your questionnaire', items };
}

/* ------------------------------------------------------- good to know */

function pregnancyTips(week: number): PanelInsight[] {
  const toTerm = Math.max(0, 37 - week);
  if (week < 13) {
    return [
      { tone: 'info', title: 'Folic acid every day until week 12', detail: 'It protects your baby’s spine and brain while they form, which happens in these first weeks.' },
      { tone: 'info', title: 'Book your first antenatal visit', detail: 'The dating scan and booking bloods (blood group, haemoglobin, infections) set up the whole care schedule.' },
      { tone: 'good', title: 'Nausea usually eases by 14–16 weeks', detail: 'Small, frequent, plain meals help. If you can’t keep fluids down for a day, call your care team. It can be treated.' },
      { tone: 'warn', title: 'Go to hospital now for', detail: 'Heavy bleeding, severe pain low in your belly or on one side, pain at the tip of your shoulder, or fainting.' },
    ];
  }
  if (week < 20) {
    return [
      { tone: 'good', title: 'Energy often comes back now', detail: 'A good time for regular gentle exercise. About 150 minutes a week of walking or similar is safe for most pregnancies.' },
      { tone: 'info', title: 'Anomaly scan at 18–22 weeks', detail: 'It checks your baby’s organs and growth. Ask when yours is booked if no one has said.' },
      { tone: 'info', title: 'Iron and calcium matter more each week', detail: 'Iron-rich foods (lentils, leafy greens, eggs, meat or fish) eaten with vitamin C help absorption. Take the supplements you were given.' },
    ];
  }
  if (week < 28) {
    return [
      { tone: 'info', title: 'Learn your baby’s movement pattern', detail: 'There is no set number of kicks. Learn what is normal for your baby, and report any slowing down the same day.' },
      { tone: 'info', title: 'Glucose screening at 24–28 weeks', detail: 'It checks for gestational diabetes, which is common and manageable when found.' },
      { tone: 'warn', title: 'Know the signs of pre-eclampsia', detail: 'A severe headache, blurred vision, sudden swelling of the face or hands, or pain under the ribs: be seen today. Two of them together, or a blood pressure of 160/110 or more: go now.' },
      { tone: 'info', title: 'Check your vaccine plan', detail: 'Some maternal vaccines are timed for this stretch of pregnancy so protection reaches your baby before birth.' },
    ];
  }
  if (week < 37) {
    return [
      { tone: 'info', title: 'Go to sleep on your side', detail: 'From 28 weeks, falling asleep on your side (either side) is linked to a lower stillbirth risk. If you wake on your back, just turn over.' },
      { tone: 'info', title: 'Iron demand is at its peak', detail: 'Your baby stores iron in these final weeks for their first six months. Ask for a haemoglobin check if you feel unusually tired or breathless.' },
      { tone: 'warn', title: 'Learn the signs of early labour', detail: `${toTerm} ${toTerm === 1 ? 'week' : 'weeks'} until full term. Regular tightening, leaking fluid or constant back pressure before then: go to hospital now.` },
      { tone: 'good', title: 'Plan for the birth', detail: 'Pack a bag by 36 weeks, plan transport, and save the labour ward’s number in your phone.' },
    ];
  }
  return [
    { tone: 'good', title: 'You are full term', detail: 'Labour can start any day. Regular, strengthening contractions, your waters breaking, or a “show” are the usual signs.' },
    { tone: 'warn', title: 'Go in straight away if', detail: 'There is bleeding, green or brown fluid, reduced movements, or constant severe pain.' },
    { tone: 'info', title: 'Past your due date', detail: 'Ask your team about their plan after 41 weeks. Most offer induction around then.' },
    { tone: 'good', title: 'The first hour after birth', detail: 'Skin-to-skin and a first breastfeed within the hour help your baby’s breathing, warmth and blood sugar.' },
  ];
}

function infantTips(ageMonths: number): PanelInsight[] {
  if (ageMonths < 1.5) {
    return [
      { tone: 'warn', title: 'Warning signs for you', detail: 'Go to hospital now for soaking a pad in an hour, a fit, chest pain or trouble breathing. Be seen today for a fever, a severe headache, or a painful swollen leg.' },
      { tone: 'info', title: 'Feed 8–12 times a day', detail: 'Feed on demand. From day five, six or more wet nappies a day show your baby is getting enough milk.' },
      { tone: 'good', title: 'The baby blues usually pass by two weeks', detail: 'If low mood lasts longer, or you feel unable to cope, tell your clinician. Help works.' },
      { tone: 'info', title: 'Six-week check', detail: 'There is a check for you as well as your baby. Bring questions about your recovery, contraception and mood.' },
    ];
  }
  if (ageMonths < 3) {
    return [
      { tone: 'info', title: 'Vaccines at 6, 10 and 14 weeks', detail: 'This is the busiest stretch of the schedule. Your vaccine plan shows which doses are due.' },
      { tone: 'info', title: 'Safe sleep', detail: 'On their back, on a flat firm surface of their own, with nothing loose around them, for every sleep.' },
      { tone: 'info', title: 'Contraception', detail: 'Ovulation can return before your first period. Breastfeeding only prevents pregnancy reliably if it is exclusive, under six months, and your periods haven’t returned.' },
      { tone: 'good', title: 'First smiles', detail: 'Most babies smile back at you between six and eight weeks. Mention it at a check if you haven’t seen one by three months.' },
    ];
  }
  if (ageMonths < 6) {
    return [
      { tone: 'info', title: 'Breastmilk only until six months', detail: 'No water or other food is needed before six months, even in hot weather. Breastmilk is enough.' },
      { tone: 'good', title: 'Daily tummy time', detail: 'A few minutes several times a day while awake builds the neck and shoulder strength needed for rolling and sitting.' },
      { tone: 'info', title: 'Your pelvic floor', detail: 'A few minutes of pelvic floor exercises a day helps with leaks and back pain, however your baby was born.' },
    ];
  }
  return [
    { tone: 'info', title: 'Solid foods alongside milk', detail: 'From six months, start soft mashed family foods two to three times a day and keep breastfeeding. Avoid honey before one year.' },
    { tone: 'info', title: 'Measles–rubella vaccine at 9 months', detail: 'Check your vaccine plan for the dose and the date.' },
    { tone: 'warn', title: 'Make the home safe for crawling', detail: 'Small objects, open water, stairs and hot surfaces become risks as soon as your baby moves.' },
    { tone: 'good', title: 'Talk, read and play', detail: 'Naming things and copying their sounds builds language long before the first words.' },
  ];
}

function childTips(ageMonths: number): PanelInsight[] {
  const water: PanelInsight = {
    tone: 'warn', title: 'Water safety', detail: 'Drowning is a leading cause of death for young children in Bangladesh. Never leave them alone near ponds, buckets or bathwater, even for a moment.',
  };
  if (ageMonths < 24) {
    return [
      water,
      { tone: 'info', title: 'Family food, three meals and snacks', detail: 'Toddlers can share family meals, chopped small, plus one or two snacks. Breastfeeding can continue to two years and beyond.' },
      { tone: 'good', title: 'Words to listen for', detail: 'Most children have a few words by 15 months and are joining two words by 24 months. Ask at a check if not.' },
      { tone: 'info', title: 'Second measles–rubella dose', detail: 'Due around 15 months. Your vaccine plan shows whether it’s done.' },
    ];
  }
  if (ageMonths < 60) {
    return [
      water,
      { tone: 'info', title: '10–13 hours of sleep', detail: 'Including naps. A calm, regular bedtime routine helps more than an early bedtime.' },
      { tone: 'info', title: 'Under an hour of screens', detail: 'WHO advises under an hour a day for 2–4 year olds. Less is better, and none at mealtimes or bedtime.' },
      { tone: 'good', title: 'Play every day', detail: 'At least three hours of active play spread through the day builds strength, balance and sleep.' },
    ];
  }
  return [
    { tone: 'info', title: '9–12 hours of sleep', detail: 'School-age children still need more sleep than adults. A consistent bedtime protects concentration.' },
    { tone: 'good', title: 'An hour of activity a day', detail: 'Running, games and cycling count. It doesn’t need to be in one go.' },
    { tone: 'info', title: 'Teeth and eyes', detail: 'Brushing twice a day with fluoride toothpaste, and an eye check if they squint or sit close to screens.' },
  ];
}

function planningTips(): PanelInsight[] {
  return [
    { tone: 'info', title: 'A pre-pregnancy check', detail: 'Blood pressure, blood sugar, haemoglobin and rubella immunity are worth knowing before you conceive. It takes one visit.' },
    { tone: 'info', title: 'Learn your cycle', detail: 'Ovulation is usually about 14 days before your next period. Logging your cycles for a few months shows your fertile window.' },
    { tone: 'good', title: 'A healthy start for both of you', detail: 'Stopping smoking, limiting caffeine and keeping active improves fertility for you and your partner.' },
  ];
}

function generalTips(): PanelInsight[] {
  return [
    { tone: 'info', title: 'Know your blood pressure', detail: 'High blood pressure has no symptoms. A check once a year is enough when it’s normal.' },
    { tone: 'good', title: '150 minutes of activity a week', detail: 'Brisk walking counts. Spread it over most days.' },
    { tone: 'info', title: '7–9 hours of sleep', detail: 'Regular sleep and wake times help mood, weight and blood pressure.' },
  ];
}

/** After a loss. Nothing here mentions a baby, a week, or trying again as a duty. */
function lossTips(bloodGroup = ''): PanelInsight[] {
  const negative = rhNegative(bloodGroup);
  const known = /[abo]/i.test(bloodGroup) && /[+\-−]|pos|neg/i.test(bloodGroup);
  return [
    { tone: 'warn', title: 'Go to hospital now for', detail: 'Soaking a pad in an hour, fainting, severe belly pain, or a fever with shivering.' },
    { tone: 'info', title: 'What is usual', detail: 'Bleeding like a period that slowly gets lighter, and cramps for a few days. Bleeding that gets heavier, smells bad, or lasts beyond two weeks needs a visit.' },
    ...(negative ? [{ tone: 'warn' as const, title: `Your blood group is ${bloodGroup}`, detail: 'Ask today whether you need an anti-D injection. It works best within 72 hours of the bleeding, and it protects a later pregnancy.' }]
      : known ? []
      : [{ tone: 'info' as const, title: 'If your blood group is negative', detail: 'Ask today whether you need an anti-D injection. It works best within 72 hours.' }]),
    { tone: 'info', title: 'Milk may still come', detail: 'It can come in after a loss from the middle months. A firm bra and cool cloths ease it. Do not press it out. A hot, red, painful breast needs to be seen.' },
    { tone: 'good', title: 'It was not something you did', detail: 'Most early losses happen because the pregnancy could not have developed. Work, food, sex and ordinary lifting do not cause them.' },
    { tone: 'info', title: 'Contraception, and later', detail: 'You can become pregnant again within weeks. Talk to a health worker about what you want next, in your own time.' },
  ];
}

function goodToKnow(i: InsightInput): Panel {
  if (i.stage === 'loss') {
    return { title: 'Good to know', subtitle: 'For your recovery, at your pace', items: lossTips(i.bloodGroup) };
  }
  /*
   * The week is counted from her LMP and stops at 42, so 42 means "42 or
   * later" — almost always dates that were never updated after the birth.
   * Tips for week 42 would be advice for a pregnancy that has ended.
   */
  if (i.stage === 'pregnant' && i.week !== null && i.week >= 42) {
    return {
      title: 'Past your due date',
      subtitle: 'If your baby has arrived, switch your stage to new mother so this follows your baby',
      items: [
        { tone: 'warn', title: 'Still expecting?', detail: 'Past 41 weeks most clinics offer monitoring or induction. If you have not been seen, call your midwife or maternity unit today.' },
        { tone: 'info', title: 'Had your baby?', detail: 'Update your stage in your profile. Your dashboard will then track your recovery and your baby instead of a pregnancy week.' },
      ],
    };
  }
  if (i.stage === 'pregnant' && i.week !== null) {
    return {
      title: `Good to know at week ${i.week}`,
      subtitle: 'Guidance for this stage of pregnancy',
      items: pregnancyTips(i.week),
    };
  }
  if ((i.stage === 'new-mother' || i.stage === 'parent') && i.child) {
    const m = i.child.ageMonths;
    return {
      title: `Good to know at ${ageWords(m)}`,
      subtitle: m < 12 ? 'Guidance for this stage, for you and your baby' : 'Guidance for your child’s age',
      items: m < 12 ? infantTips(m) : childTips(m),
    };
  }
  if (i.stage === 'new-mother') {
    return { title: 'Good to know after a birth', subtitle: 'Add your baby’s date of birth to tailor this', items: infantTips(0) };
  }
  if (i.stage === 'parent') {
    return { title: 'Good to know', subtitle: 'Add your child’s date of birth to tailor this', items: childTips(24) };
  }
  if (i.stage === 'planning') {
    return { title: 'Good to know before a pregnancy', subtitle: 'Guidance for planning', items: planningTips() };
  }
  if (i.stage === 'pregnant') {
    return { title: 'Good to know', subtitle: 'Add your due date to tailor this to your week', items: pregnancyTips(20) };
  }
  return { title: 'Good to know', subtitle: 'Everyday health', items: generalTips() };
}

/* ------------------------------------------------------------- public */

export function buildPanels(i: InsightInput): InsightPanels {
  const other = i.stage === 'pregnant' && i.week !== null ? babyInPregnancy(i)
    : i.stage === 'new-mother' || i.stage === 'parent' ? childPanel(i)
    : i.stage === 'planning' ? prepPanel(i)
    : null;
  return { you: youPanel(i), other, goodToKnow: goodToKnow(i) };
}
