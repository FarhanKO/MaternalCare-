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
 * offline. The AI layer (Claude's suggestions, Infermedica triage) is added
 * on top by the server, labelled, and can never remove what is here — see
 * models/insightsAiModel.js.
 */
import type { Symptom } from '@/data/symptoms';
import { nameIn } from '@/data/symptoms';
import { childUrgent } from '@/data/childSymptoms';
import type { HistoryLine, VitalAlert, WeightGain } from '@/data/records';
import type { LifeStage } from '@/lib/api';
import { kickStatus, moodTone, stageFor, usualSleep, WATER_GOAL, type Tone } from '@/lib/health';
import { savedName, type TFn } from '@/i18n/translate';
import type { Lang } from '@/i18n';
import { assessChild } from '@/lib/person';
import { atLeast, conditionsIn, rhNegative, urgency } from '@clinical';

export type InsightSource = 'rules' | 'ai' | 'infermedica';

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
  /** her language: the panels are built as finished sentences, in this one */
  t: TFn;
  lang: Lang;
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
function ageWords(months: number, t: TFn): string {
  if (months < 2) {
    const weeks = Math.max(0, Math.round(months * 4.35));
    return weeks === 1 ? t('ins.1Week') : t('ins.weeks', { weeks });
  }
  if (months < 24) return t('ins.months', { months });
  const years = Math.floor(months / 12);
  return years === 1 ? t('ins.1Year') : t('ins.years', { years });
}

/* ------------------------------------------------------- about her */

function youPanel(i: InsightInput): Panel {
  const { t } = i;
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
      title: `${savedName(t, a.metric)}: ${a.value}`,
      detail: a.message ?? t('ins.outsideTheUsualRange'),
    });
  }

  if (hydration === null) {
    // nothing logged, nothing to say
  } else if (hydration < 60) {
    items.push({
      tone: 'warn',
      title: breastfeeding ? t('ins.lowFluidsCanAffect') : t('ins.youAreBehindOn'),
      detail: breastfeeding
        ? t('ins.breastfeedingUsesALot')
        : pregnant
          ? t('ins.yourBloodVolumeRises')
          : t('ins.lowFluidsShowUp'),
    });
  } else {
    items.push({
      tone: 'good',
      title: t('ins.hydrationOnTrack'),
      detail: breastfeeding
        ? t('ins.goodFluidIntakeKeeps')
        : pregnant
          ? t('ins.goodFluidIntakeSupports')
          : t('ins.goodFluidIntakeSupports2'),
    });
  }

  if (mood === null) {
    // she has not said
  } else if (loss) {
    items.push({
      tone: mood === 'good' ? 'good' : 'info',
      title: t('ins.howeverTodayFeelsIs'),
      detail: t('ins.griefComesInWaves'),
    });
  } else if (newMother && (mood === 'warn' || mood === 'danger')) {
    items.push({
      tone: 'warn',
      title: t('ins.feelingLowAfterA'),
      detail: t('ins.tearfulAnxiousDaysIn'),
    });
  } else if (mood === 'warn' || mood === 'danger') {
    items.push({
      tone: 'warn',
      title: t('ins.aHeavyEmotionalLoad'),
      detail: t('ins.feelingAffectsSleepAppetite', { toLowerCase: savedName(t, i.moodName!).toLowerCase() }),
    });
  } else {
    items.push({ tone: 'good', title: t('ins.moodSteady'), detail: t('ins.aSettledMoodSupports') });
  }

  // sleep: only when she has logged nights, and judged by what is realistic at her stage
  if (typeof i.sleepAvg === 'number' && Number.isFinite(i.sleepAvg)) {
    if (newMother && i.sleepAvg < 7) {
      items.push({
        tone: 'info',
        title: t('ins.brokenSleepIsExpected'),
        detail: t('ins.restWhenYourBaby'),
      });
    } else if (i.sleepAvg < 7) {
      items.push({
        tone: 'warn',
        title: t('ins.averagingHOfSleep', { x: i.sleepAvg.toFixed(1) }),
        detail: pregnant
          ? t('ins.shortSleepInPregnancy')
          : t('ins.regularlyUnder7Hours'),
      });
    }
  }

  if (pregnant && i.weightGain && i.weightGain.status !== 'on-track') {
    items.push({
      tone: 'info',
      title: i.weightGain.status === 'above' ? t('ins.weightGainAboveThe') : t('ins.weightGainBelowThe'),
      detail: t('ins.kgSoFarExpected', { gainedKg: i.weightGain.gainedKg, week: i.weightGain.week, low: i.weightGain.expected.low, high: i.weightGain.expected.high }),
    });
  }

  if (loss && (typeof i.sleepAvg !== 'number' || i.sleepAvg < 7)) {
    items.push({
      tone: 'info',
      title: t('ins.restWithoutAReason'),
      detail: t('ins.yourBodyIsRecovering'),
    });
  }

  if (longest >= 7) {
    items.push({
      tone: 'warn',
      title: t('ins.aSymptomIsNot'),
      detail: t('ins.somethingHasBeenThere', { longest }),
    });
  }
  if (has(i.symptoms, 'Heartburn', 'Nausea')) {
    items.push({
      tone: 'info',
      title: t('ins.digestiveSymptoms'),
      detail: t('ins.smallerMoreFrequentMeals'),
    });
  }

  if (newMother && /c-?section|caesarean/i.test(i.child?.delivery ?? '') && (i.child?.ageMonths ?? 99) < 2) {
    items.push({
      tone: 'info',
      title: t('ins.healingAfterACaesarean'),
      detail: t('ins.avoidLiftingAnythingHeavier'),
    });
  }

  if (!items.length) {
    items.push({ tone: 'info', title: t('ins.logADayTo'), detail: t('ins.waterSleepMoodReadings') });
  }

  // "First pregnancy" is typed in the same box and is not an illness; and what
  // the library marks private is not named on a page anyone can see
  const named = (i.conditions ?? '').split(/[,;\n]/).map((c) => c.trim())
    .filter((c) => c && !/^(none|no|nil|n\/a|first pregnancy|healthy|no .*)$/i.test(c) && !conditionsIn(c).some((x) => x.private));
  if ((pregnant || i.stage === 'planning') && named.length) {
    items.push({
      tone: 'info',
      title: t('ins.yourOngoingConditions'),
      detail: t('ins.youListedConditionsLike', { x: named.map((c) => (i.lang === 'bn' && conditionsIn(c)[0]?.bn) || c).join(', '), x2: pregnant ? t('ins.inPregnancy') : t('ins.beforeAndDuringA') }),
    });
  }

  const title = pregnant ? t('ins.effectOnYou') : loss ? t('ins.lookingAfterYou') : newMother ? t('ins.yourRecovery') : t('ins.yourHealth');
  return { title, subtitle: t('ins.fromWhatYouLogged'), items };
}

/* ----------------------------------------- the baby, the child, or prep */

function babyInPregnancy(i: InsightInput): Panel & { kind: 'baby' } {
  const { t } = i;
  const week = i.week ?? 0;
  const items: PanelInsight[] = [];

  if (week >= 24) {
    const k = kickStatus(i.kicks, week, t);
    items.push({
      tone: k.tone,
      title: i.kicks === null ? t('ins.yourBabysMovements') : i.kicks === 0 ? t('ins.noMovementFeltToday') : t('ins.movementsToday', { kicks: i.kicks }),
      detail: k.text,
    });
  } else if (week >= 16) {
    items.push({
      tone: 'info',
      title: t('ins.firstMovementsAreOn'),
      detail: t('ins.mostPeopleFirstFeel'),
    });
  }

  if (i.water !== null && i.water < WATER_GOAL * 0.6) {
    items.push({
      tone: 'warn',
      title: t('ins.yourFluidsHelpYour'),
      detail: t('ins.dehydrationCanLowerThe'),
    });
  }
  if (i.moodName && /warn|danger/.test(moodTone(i.moodName))) {
    items.push({
      tone: 'info',
      title: t('ins.supportHelpsYouBoth'),
      detail: t('ins.longRunningStressIn'),
    });
  }
  if (i.weekNote) items.push({ tone: 'good', title: t('ins.week', { week }), detail: i.weekNote });
  if (week < 13) {
    items.push({
      tone: 'info',
      title: t('ins.yourBabysOrgansAre'),
      detail: t('ins.thisIsWhenThe'),
    });
  }

  return { kind: 'baby', title: t('ins.effectOnBaby'), subtitle: t('ins.weekAndTodaysLogs', { week }), items };
}

function childPanel(i: InsightInput): (Panel & { kind: 'baby' | 'child' }) | null {
  const { t } = i;
  const kind = i.stage === 'new-mother' ? 'baby' : 'child';
  if (!i.child) {
    return {
      kind,
      title: kind === 'baby' ? t('ins.yourBaby') : t('ins.yourChild'),
      items: [{
        tone: 'info',
        title: t('ins.addYourSDetails', { kind }),
        detail: t('ins.withADateOf'),
      }],
    };
  }

  const { ageMonths } = i.child;
  const who = i.child.name?.trim() || t('ins.your', { kind });
  const items: PanelInsight[] = [];

  // their urgent symptoms first: age decides how serious a fever is
  for (const s of i.childSymptoms.filter((x) => childUrgent(x, ageMonths))) {
    const { urgency: level } = assessChild({ ageMonths, symptoms: [s] });
    const act = urgency(level, i.lang);
    items.push({
      tone: 'danger',
      title: `${nameIn(s.name, i.lang, 'child')}: ${act.label.toLowerCase()}`,
      detail: ageMonths < 3 ? t('ins.inABabyThis', { text: act.text }) : act.text,
    });
  }
  // the rest: what needs a visit this week, then what is only dragging on
  const quiet = i.childSymptoms.filter((x) => !childUrgent(x, ageMonths));
  for (const s of quiet) {
    const { urgency: level } = assessChild({ ageMonths, symptoms: [s] });
    if (atLeast(level, 'soon')) {
      const act = urgency(level, i.lang);
      items.push({ tone: 'warn', title: `${nameIn(s.name, i.lang, 'child')}: ${act.label.toLowerCase()}`, detail: act.text });
    } else if (stageFor(s.daysPresent) !== 'new') {
      items.push({
        tone: 'warn',
        title: t('ins.day', { name: nameIn(s.name, i.lang, 'child'), daysPresent: s.daysPresent }),
        detail: t('ins.notClearingUpBy'),
      });
    }
  }

  const feeds = i.childToday?.feeds;
  if (ageMonths < 6 && typeof feeds === 'number' && feeds > 0) {
    items.push(feeds < 6
      ? { tone: 'info', title: t('ins.feedsSoFarToday', { feeds }), detail: t('ins.newbornsUsuallyFeed8') }
      : { tone: 'good', title: t('ins.feedsToday', { feeds }), detail: t('ins.inTheUsualRange') });
  }

  const sleep = i.childToday?.sleepHours;
  if (typeof sleep === 'number' && sleep > 0) {
    // NSF / AAP ranges, naps included
    const [lo, hi] = usualSleep(ageMonths);
    items.push(sleep < lo - 2
      ? { tone: 'info', title: t('ins.hOfSleepSo', { sleep }), detail: t('ins.childrenOfUsuallyNeed', { ageMonths: ageWords(ageMonths, t), lo, hi }) }
      : { tone: 'good', title: t('ins.hOfSleep', { sleep }), detail: t('ins.closeToTheHours', { lo, hi, ageMonths: ageWords(ageMonths, t) }) });
  }

  if (!items.length) {
    items.push({
      tone: 'info',
      title: t('ins.logADayTo'),
      detail: kind === 'baby'
        ? t('ins.feedsSleepAndAny')
        : t('ins.sleepAndAnySymptoms'),
    });
  }

  return {
    kind,
    title: kind === 'baby' ? t('ins.yourBaby') : t('ins.yourChild'),
    subtitle: `${who === `your ${kind}` ? t('ins.at') : t('ins.at2', { who })} ${ageWords(ageMonths, t)}`,
    items,
  };
}

function prepPanel(i: InsightInput): Panel & { kind: 'prep' } {
  const { t } = i;
  const items: PanelInsight[] = [];
  const folic = answer(i.history, 'folic');
  const trying = answer(i.history, 'trying');
  const cycle = answer(i.history, 'cycle');

  if (/diabet|epilep|seizure|thalass|sickle/i.test(i.conditions ?? '')) {
    items.push({ tone: 'warn', title: t('ins.askForYourOwn'), detail: t('ins.withAConditionYou') });
  }
  if (folic === 'Yes') {
    items.push({ tone: 'good', title: t('ins.folicAcidKeepGoing'), detail: t('ins.keepTakingItDaily') });
  } else {
    items.push({ tone: 'warn', title: t('ins.startFolicAcidNow'), detail: t('ins.aDaily400Microgram') });
  }

  const olderThan35 = (i.age ?? 0) >= 35;
  if (trying === 'Over a year' || (olderThan35 && trying === '6–12 months')) {
    items.push({
      tone: 'warn',
      title: t('ins.worthSeeingAClinician'),
      detail: olderThan35
        ? t('ins.from35ItsAdvised')
        : t('ins.afterAYearOf'),
    });
  }
  if (cycle === 'Irregular') {
    items.push({ tone: 'info', title: t('ins.irregularCycles'), detail: t('ins.theyMakeTheFertile') });
  }
  if (/diabet|hypertens|blood pressure|thyroid|epilep/i.test(i.conditions ?? '')) {
    items.push({ tone: 'warn', title: t('ins.planMedicinesBeforeConceiving'), detail: t('ins.someMedicinesForLong') });
  }

  return { kind: 'prep', title: t('ins.gettingReadyForPregnancy'), subtitle: t('ins.fromYourQuestionnaire'), items };
}

/* ------------------------------------------------------- good to know */

function pregnancyTips(week: number, t: TFn): PanelInsight[] {
  const toTerm = Math.max(0, 37 - week);
  if (week < 13) {
    return [
      { tone: 'info', title: t('ins.folicAcidEveryDay'), detail: t('ins.itProtectsYourBabys') },
      { tone: 'info', title: t('ins.bookYourFirstAntenatal'), detail: t('ins.theDatingScanAnd') },
      { tone: 'good', title: t('ins.nauseaUsuallyEasesBy'), detail: t('ins.smallFrequentPlainMeals') },
      { tone: 'warn', title: t('ins.goToHospitalNow'), detail: t('ins.heavyBleedingSeverePain') },
    ];
  }
  if (week < 20) {
    return [
      { tone: 'good', title: t('ins.energyOftenComesBack'), detail: t('ins.aGoodTimeFor') },
      { tone: 'info', title: t('ins.anomalyScanAt18'), detail: t('ins.itChecksYourBabys') },
      { tone: 'info', title: t('ins.ironAndCalciumMatter'), detail: t('ins.ironRichFoodsLentils') },
    ];
  }
  if (week < 28) {
    return [
      { tone: 'info', title: t('ins.learnYourBabysMovement'), detail: t('ins.thereIsNoSet') },
      { tone: 'info', title: t('ins.glucoseScreeningAt24'), detail: t('ins.itChecksForGestational') },
      { tone: 'warn', title: t('ins.knowTheSignsOf'), detail: t('ins.aSevereHeadacheBlurred') },
      { tone: 'info', title: t('ins.checkYourVaccinePlan'), detail: t('ins.someMaternalVaccinesAre') },
    ];
  }
  if (week < 37) {
    return [
      { tone: 'info', title: t('ins.goToSleepOn'), detail: t('ins.from28WeeksFalling') },
      { tone: 'info', title: t('ins.ironDemandIsAt'), detail: t('ins.yourBabyStoresIron') },
      { tone: 'warn', title: t('ins.learnTheSignsOf'), detail: t('ins.untilFullTermRegular', { toTerm, x: toTerm === 1 ? 'week' : 'weeks' }) },
      { tone: 'good', title: t('ins.planForTheBirth'), detail: t('ins.packABagBy') },
    ];
  }
  return [
    { tone: 'good', title: t('ins.youAreFullTerm'), detail: t('ins.labourCanStartAny') },
    { tone: 'warn', title: t('ins.goInStraightAway'), detail: t('ins.thereIsBleedingGreen') },
    { tone: 'info', title: t('ins.pastYourDueDate'), detail: t('ins.askYourTeamAbout') },
    { tone: 'good', title: t('ins.theFirstHourAfter'), detail: t('ins.skinToSkinAnd') },
  ];
}

function infantTips(ageMonths: number, t: TFn): PanelInsight[] {
  if (ageMonths < 1.5) {
    return [
      { tone: 'warn', title: t('ins.warningSignsForYou'), detail: t('ins.goToHospitalNow2') },
      { tone: 'info', title: t('ins.feed812Times'), detail: t('ins.feedOnDemandFrom') },
      { tone: 'good', title: t('ins.theBabyBluesUsually'), detail: t('ins.ifLowMoodLasts') },
      { tone: 'info', title: t('ins.sixWeekCheck'), detail: t('ins.thereIsACheck') },
    ];
  }
  if (ageMonths < 3) {
    return [
      { tone: 'info', title: t('ins.vaccinesAt610'), detail: t('ins.thisIsTheBusiest') },
      { tone: 'info', title: t('ins.safeSleep'), detail: t('ins.onTheirBackOn') },
      { tone: 'info', title: t('ins.contraception'), detail: t('ins.ovulationCanReturnBefore') },
      { tone: 'good', title: t('ins.firstSmiles'), detail: t('ins.mostBabiesSmileBack') },
    ];
  }
  if (ageMonths < 6) {
    return [
      { tone: 'info', title: t('ins.breastmilkOnlyUntilSix'), detail: t('ins.noWaterOrOther') },
      { tone: 'good', title: t('ins.dailyTummyTime'), detail: t('ins.aFewMinutesSeveral') },
      { tone: 'info', title: t('ins.yourPelvicFloor'), detail: t('ins.aFewMinutesOf') },
    ];
  }
  return [
    { tone: 'info', title: t('ins.solidFoodsAlongsideMilk'), detail: t('ins.fromSixMonthsStart') },
    { tone: 'info', title: t('ins.measlesRubellaVaccineAt'), detail: t('ins.checkYourVaccinePlan2') },
    { tone: 'warn', title: t('ins.makeTheHomeSafe'), detail: t('ins.smallObjectsOpenWater') },
    { tone: 'good', title: t('ins.talkReadAndPlay'), detail: t('ins.namingThingsAndCopying') },
  ];
}

function childTips(ageMonths: number, t: TFn): PanelInsight[] {
  const water: PanelInsight = {
    tone: 'warn', title: t('ins.waterSafety'), detail: t('ins.drowningIsALeading'),
  };
  if (ageMonths < 24) {
    return [
      water,
      { tone: 'info', title: t('ins.familyFoodThreeMeals'), detail: t('ins.toddlersCanShareFamily') },
      { tone: 'good', title: t('ins.wordsToListenFor'), detail: t('ins.mostChildrenHaveA') },
      { tone: 'info', title: t('ins.secondMeaslesRubellaDose'), detail: t('ins.dueAround15Months') },
    ];
  }
  if (ageMonths < 60) {
    return [
      water,
      { tone: 'info', title: t('ins.1013HoursOf'), detail: t('ins.includingNapsACalm') },
      { tone: 'info', title: t('ins.underAnHourOf'), detail: t('ins.whoAdvisesUnderAn') },
      { tone: 'good', title: t('ins.playEveryDay'), detail: t('ins.atLeastThreeHours') },
    ];
  }
  return [
    { tone: 'info', title: t('ins.912HoursOf'), detail: t('ins.schoolAgeChildrenStill') },
    { tone: 'good', title: t('ins.anHourOfActivity'), detail: t('ins.runningGamesAndCycling') },
    { tone: 'info', title: t('ins.teethAndEyes'), detail: t('ins.brushingTwiceADay') },
  ];
}

function planningTips(t: TFn): PanelInsight[] {
  return [
    { tone: 'info', title: t('ins.aPrePregnancyCheck'), detail: t('ins.bloodPressureBloodSugar') },
    { tone: 'info', title: t('ins.learnYourCycle'), detail: t('ins.ovulationIsUsuallyAbout') },
    { tone: 'good', title: t('ins.aHealthyStartFor'), detail: t('ins.stoppingSmokingLimitingCaffeine') },
  ];
}

function generalTips(t: TFn): PanelInsight[] {
  return [
    { tone: 'info', title: t('ins.knowYourBloodPressure'), detail: t('ins.highBloodPressureHas') },
    { tone: 'good', title: t('ins.150MinutesOfActivity'), detail: t('ins.briskWalkingCountsSpread') },
    { tone: 'info', title: t('ins.79HoursOf'), detail: t('ins.regularSleepAndWake') },
  ];
}

/** After a loss. Nothing here mentions a baby, a week, or trying again as a duty. */
function lossTips(group: string | undefined, t: TFn): PanelInsight[] {
  const bloodGroup = group ?? '';
  const negative = rhNegative(bloodGroup);
  const known = /[abo]/i.test(bloodGroup) && /[+\-−]|pos|neg/i.test(bloodGroup);
  return [
    { tone: 'warn', title: t('ins.goToHospitalNow'), detail: t('ins.soakingAPadIn') },
    { tone: 'info', title: t('ins.whatIsUsual'), detail: t('ins.bleedingLikeAPeriod') },
    ...(negative ? [{ tone: 'warn' as const, title: t('ins.yourBloodGroupIs', { bloodGroup }), detail: t('ins.askTodayWhetherYou') }]
      : known ? []
      : [{ tone: 'info' as const, title: t('ins.ifYourBloodGroup'), detail: t('ins.askTodayWhetherYou2') }]),
    { tone: 'info', title: t('ins.milkMayStillCome'), detail: t('ins.itCanComeIn') },
    { tone: 'good', title: t('ins.itWasNotSomething'), detail: t('ins.mostEarlyLossesHappen') },
    { tone: 'info', title: t('ins.contraceptionAndLater'), detail: t('ins.youCanBecomePregnant') },
  ];
}

function goodToKnow(i: InsightInput): Panel {
  const { t } = i;
  if (i.stage === 'loss') {
    return { title: t('ins.goodToKnow'), subtitle: t('ins.forYourRecoveryAt'), items: lossTips(i.bloodGroup, t) };
  }
  /*
   * The week is counted from her LMP and stops at 42, so 42 means "42 or
   * later" — almost always dates that were never updated after the birth.
   * Tips for week 42 would be advice for a pregnancy that has ended.
   */
  if (i.stage === 'pregnant' && i.week !== null && i.week >= 42) {
    return {
      title: t('ins.pastYourDueDate'),
      subtitle: t('ins.ifYourBabyHas'),
      items: [
        { tone: 'warn', title: t('ins.stillExpecting'), detail: t('ins.past41WeeksMost') },
        { tone: 'info', title: t('ins.hadYourBaby'), detail: t('ins.updateYourStageIn') },
      ],
    };
  }
  if (i.stage === 'pregnant' && i.week !== null) {
    return {
      title: t('ins.goodToKnowAt', { week: i.week }),
      subtitle: t('ins.guidanceForThisStage'),
      items: pregnancyTips(i.week, t),
    };
  }
  if ((i.stage === 'new-mother' || i.stage === 'parent') && i.child) {
    const m = i.child.ageMonths;
    return {
      title: t('ins.goodToKnowAt2', { m: ageWords(m, t) }),
      subtitle: m < 12 ? t('ins.guidanceForThisStage2') : t('ins.guidanceForYourChilds'),
      items: m < 12 ? infantTips(m, t) : childTips(m, t),
    };
  }
  if (i.stage === 'new-mother') {
    return { title: t('ins.goodToKnowAfter'), subtitle: t('ins.addYourBabysDate'), items: infantTips(0, t) };
  }
  if (i.stage === 'parent') {
    return { title: t('ins.goodToKnow'), subtitle: t('ins.addYourChildsDate'), items: childTips(24, t) };
  }
  if (i.stage === 'planning') {
    return { title: t('ins.goodToKnowBefore'), subtitle: t('ins.guidanceForPlanning'), items: planningTips(t) };
  }
  if (i.stage === 'pregnant') {
    return { title: t('ins.goodToKnow'), subtitle: t('ins.addYourDueDate'), items: pregnancyTips(20, t) };
  }
  return { title: t('ins.goodToKnow'), subtitle: t('ins.everydayHealth'), items: generalTips(t) };
}

/* ------------------------------------------------------------- public */

export function buildPanels(i: InsightInput): InsightPanels {
  const other = i.stage === 'pregnant' && i.week !== null ? babyInPregnancy(i)
    : i.stage === 'new-mother' || i.stage === 'parent' ? childPanel(i)
    : i.stage === 'planning' ? prepPanel(i)
    : null;
  return { you: youPanel(i), other, goodToKnow: goodToKnow(i) };
}
