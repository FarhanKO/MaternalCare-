import { motion } from 'framer-motion';
import {
  Apple, Baby, CalendarDays, CheckCircle2, Clock, Droplets, HeartPulse,
  Moon, Phone, Ruler, Scale, Stethoscope, Syringe, TrendingUp,
} from 'lucide-react';
import { isKnownStage, STAGE_THEME } from '@/components/stage/theme';
import { cn } from '@/lib/cn';
import { savedName, useT } from '@/i18n';
import type { LifeStage } from '@/lib/api';
import type { ChildState, Vaccination } from '@/data/records';
import type { Pregnancy, WeightGain } from '@/data/records';
import type { TKey } from '@/i18n/translate';

/**
 * The card at the top of the mother's dashboard.
 *
 * This used to be one hard-coded pregnancy hero shown to everybody. Two
 * separate problems came out of that.
 *
 * It ignored her life stage. The app has always let a woman say she is
 * planning a pregnancy, pregnant, a new mother, or the parent of a young
 * child — and then showed all four of them a forty-week countdown. Somebody
 * planning a pregnancy was told she was 29 weeks into one.
 *
 * And most of what it displayed was written into the source. "December 2025",
 * a day strip fixed at the 15th to the 21st, "Due · Apr 2", "Butternut squash ·
 * 35.6 cm · 760 g", "148 bpm", "5 days ahead of average growth", and a
 * "Second trimester" label that sat there while the model said third. Every one
 * of those contradicted the app's own record: it had her due in November, at
 * 73 days out, carrying something the size of an eggplant. A mother reading the
 * most prominent card in the product was reading the wrong due date.
 *
 * So: four heroes, one per stage, and every figure on all of them comes from
 * her record. Where a figure is not known, the tile says so rather than
 * inventing one — there is no "heartbeat" tile any more, because this app has
 * never measured a fetal heartbeat.
 */

const ORDINAL = ['th', 'st', 'nd', 'rd'];
const ord = (n: number) => {
  const r = n % 100;
  return r >= 11 && r <= 13 ? `${n}th` : `${n}${ORDINAL[n % 10] || 'th'}`;
};

/** The real week around today, so the strip is a calendar and not decoration. */
function thisWeek(locale: string) {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      key: d.toISOString().slice(0, 10),
      letter: d.toLocaleDateString(locale, { weekday: 'narrow' }),
      day: d.getDate(),
      today: d.toDateString() === now.toDateString(),
    };
  });
}

/**
 * The next visit in the national programme, by age. With nothing on record the
 * tile said "None due" to the mother of a week-old baby.
 */
const VISITS: [untilDay: number, label: TKey][] = [
  [14, 'hero.bcgNow'], [49, 'hero.at6Weeks'], [77, 'hero.at10Weeks'], [105, 'hero.at14Weeks'],
  [300, 'hero.mrAt9Months'], [480, 'hero.mrAt15Months'],
];
export function nextVisit(dob: string, now = Date.now()): TKey {
  const days = Math.floor((now - new Date(`${dob.slice(0, 10)}T00:00:00`).getTime()) / 86400000);
  return VISITS.find(([until]) => days <= until)?.[1] ?? 'hero.checkCard';
}

function Tile({ icon: Icon, label, value, note }: {
  icon: typeof Clock; label: string; value: string; note?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/25 bg-white/15 p-4 backdrop-blur-md">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/75">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1.5 text-xl font-extrabold leading-none sm:text-2xl">{value}</div>
      {note && <div className="mt-1.5 text-[11px] font-semibold leading-snug text-white/90">{note}</div>}
    </div>
  );
}

function Shell({
  stage, month, days, badge, children, footer,
}: {
  stage: string;
  month: string;
  days: ReturnType<typeof thisWeek>;
  badge: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-4xl p-6 text-white shadow-glass-lg sm:p-8"
      style={{ background: STAGE_THEME[isKnownStage(stage) ? stage : 'pregnant'].hero }}
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-white/15 blur-3xl" />

      <div className="relative">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-white/90">{month}</div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md">
            {badge}
          </span>
        </div>

        {/* the real week, with today actually today */}
        <div className="mx-auto mt-4 flex max-w-xl items-center justify-between gap-1">
          {days.map((d) => (
            <div key={d.key} className="flex flex-col items-center gap-1.5">
              <span className="text-[11px] font-semibold text-white/70">{d.letter}</span>
              <span className={cn(
                'grid h-9 w-9 place-items-center rounded-full text-sm font-bold transition',
                d.today ? 'bg-white text-ink shadow-lg' : 'text-white/90',
              )}
              >
                {d.day}
              </span>
              <span className={cn('h-1 w-1 rounded-full', d.today ? 'bg-white' : 'bg-white/30')} />
            </div>
          ))}
        </div>

        {children}

        {footer && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">{footer}</div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- pregnant */

const MILESTONES: { wk: number; label: TKey }[] = [
  { wk: 12, label: 'hero.endOf1stTri' },
  { wk: 20, label: 'hero.anomalyScan' },
  { wk: 24, label: 'hero.viability' },
  { wk: 37, label: 'hero.fullTerm' },
];

const TRI_NAME: TKey[] = ['hero.firstTrimester', 'hero.firstTrimester', 'hero.secondTrimester', 'hero.thirdTrimester'];

/** "April 2" in her language: the server's own string is always English. */
const dueDay = (p: Pregnancy, locale: string) =>
  new Date(`${p.edd}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' });

function PregnancyArc({ pregnancy }: { pregnancy: Pregnancy }) {
  const { t, lang, locale } = useT();
  const week = pregnancy.week;
  const total = 40;
  const W = 900; const H = 224; const cx = 450; const topY = 46; const rise = 132;
  const alpha = 2 * Math.atan((2 * rise) / W);
  const R = (W / 2) / Math.sin(alpha);
  const cy = topY + R;
  const at = (f: number) => {
    const a = Math.PI / 2 + alpha - f * 2 * alpha;
    return { x: cx + R * Math.cos(a), y: cy - R * Math.sin(a) };
  };
  const f = Math.min(1, week / total);
  const L = at(0); const Rt = at(1); const M = at(f);
  // in the first and last weeks her marker leans inward: centred, half of it fell off a phone's card
  const lean = f > 0.85 ? ((f - 0.85) / 0.15) * 45 : f < 0.15 ? ((f - 0.15) / 0.15) * 45 : 0;
  const arcLen = R * 2 * alpha;
  const d = `M ${L.x.toFixed(1)} ${L.y.toFixed(1)} A ${R.toFixed(1)} ${R.toFixed(1)} 0 0 1 ${Rt.x.toFixed(1)} ${Rt.y.toFixed(1)}`;
  const pctL = (p: { x: number; y: number }) => `${(p.x / W) * 100}%`;
  const pctT = (p: { x: number; y: number }) => `${(p.y / H) * 100}%`;
  const dueShort = dueDay(pregnancy, locale);

  /*
   * The trimester name, the week and the baby's size. On a wide card it is
   * laid over the middle of the arc; the overlays below are placed by
   * percentage of the arc's box, and their fixed-size text needs the arc to
   * be tall enough. At a phone's width the arc is ~80px tall, which is not,
   * so there the same block sits in normal flow beneath the arc (and the
   * trimester markers are dropped — the arc's dots still show where they
   * are). Rendered twice, one hidden per breakpoint, so the two never share
   * a box and the percentages stay measured against the arc alone.
   */
  const centre = (
    <>
      {/* the trimester the model computed, not one written down once */}
      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
        {TRI_NAME[pregnancy.trimester] ? t(TRI_NAME[pregnancy.trimester]) : ''}
      </span>
      <div className="flex items-end justify-center gap-1.5 leading-none">
        <span className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">{week}</span>
        <span className="pb-1 text-base font-bold text-white/80">{t('hero.weeks')}</span>
      </div>
      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-md">
        <Apple className="h-3.5 w-3.5 flex-none" /> {(lang === 'bn' && pregnancy.babySize.fruitBn) || pregnancy.babySize.fruit} · {pregnancy.babySize.length} · {pregnancy.babySize.weight}
      </div>
    </>
  );

  return (
    <div className="w-full">
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id="arcFill" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
          </linearGradient>
        </defs>
        <path d={d} fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth={14} strokeLinecap="round" />
        <motion.path
          d={d}
          fill="none"
          stroke="url(#arcFill)"
          strokeWidth={14}
          strokeLinecap="round"
          strokeDasharray={arcLen}
          initial={{ strokeDashoffset: arcLen }}
          whileInView={{ strokeDashoffset: arcLen * (1 - f) }}
          viewport={{ once: true }}
          transition={{ duration: 1.7, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: 'drop-shadow(0 3px 8px rgba(0,0,0,0.12))' }}
        />
        {MILESTONES.map((mst) => {
          const p = at(mst.wk / total);
          return <circle key={mst.wk} cx={p.x} cy={p.y} r={2.6} fill="rgba(255,255,255,0.6)" />;
        })}
        {[13, 27].map((t) => {
          const p = at(t / total);
          return <circle key={t} cx={p.x} cy={p.y} r={4} fill="rgba(255,255,255,0.92)" />;
        })}
        <circle cx={M.x} cy={M.y} r={11} fill="#fff" />
        <circle cx={M.x} cy={M.y} r={5} fill="#f76592" />
      </svg>

      <div className="pointer-events-none absolute whitespace-nowrap" style={{ left: pctL(L), top: pctT(L), transform: 'translate(0, 10px)' }}>
        <div className="text-[11px] font-bold leading-tight text-white">{t('hero.week0')}</div>
        <div className="text-[10px] font-medium text-white/70">{t('hero.conception')}</div>
      </div>
      <div className="pointer-events-none absolute whitespace-nowrap text-right" style={{ left: pctL(Rt), top: pctT(Rt), transform: 'translate(-100%, 10px)' }}>
        <div className="text-[11px] font-bold leading-tight text-white">{t('hero.week40')}</div>
        {/* her real due date, not a date typed into the source */}
        <div className="text-[10px] font-medium text-white/70">{t('hero.due', { dueShort })}</div>
      </div>

      {[{ wk: 13, t: t('hero.2ndTri') }, { wk: 27, t: t('hero.3rdTri') }].map((it) => {
        const p = at(it.wk / total);
        return (
          <div key={it.wk} className="pointer-events-none absolute hidden sm:block" style={{ left: pctL(p), top: pctT(p), transform: 'translate(-50%, 55%)' }}>
            <span className="whitespace-nowrap rounded-full bg-white/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white backdrop-blur-md">{it.t}</span>
          </div>
        );
      })}

      <div className="pointer-events-none absolute" style={{ left: pctL(M), top: pctT(M), transform: `translate(${-50 - lean}%, -210%)` }}>
        <span className="whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-rose-600 shadow-lg">{t('hero.youWk', { week })}</span>
      </div>

      <div className="pointer-events-none absolute left-1/2 hidden -translate-x-1/2 text-center sm:block" style={{ top: '44%' }}>
        {centre}
      </div>
    </div>
    <div className="pointer-events-none mt-9 text-center sm:hidden">
      {centre}
    </div>
    </div>
  );
}

/* ------------------------------------------------------------------ API */

export interface StageHeroProps {
  stage: LifeStage;
  pregnancy: Pregnancy | null;
  child: ChildState | null;
  weightGain: WeightGain | null;
  vaccinations: Vaccination[];
  locale: string;
  onEditDates: () => void;
  /** false while her pregnancy is still being fetched */
  pregnancyLoaded?: boolean;
  /** the baby has arrived, or the pregnancy has ended */
  onStageChange: () => void;
  /** the next stage itself, when the card already knows which one it is */
  onStageGo: (to: 'pregnant' | 'new-mother' | 'parent') => void;
  /** after a loss: old reminders may still be about the pregnancy */
  onReminders: () => void;
}

export function StageHero({
  stage, pregnancy, child, weightGain, vaccinations, locale, onEditDates, pregnancyLoaded = true,
  onStageChange, onStageGo, onReminders,
}: StageHeroProps) {
  const { t, lang } = useT();
  const link = (label: string, onClick: () => void) => (
    <button
      type="button" onClick={onClick}
      className="-ml-3 inline-flex min-h-[44px] items-center rounded-2xl px-3 text-[13px] font-bold text-white underline decoration-white/50 underline-offset-4 transition hover:decoration-white"
    >
      {label}
    </button>
  );
  const changed = link(t('stage.change.open'), onStageChange);
  /** the white button: the one thing this card is most likely opened for */
  const next = (to: 'pregnant' | 'new-mother' | 'parent', label: string) => {
    const Icon = STAGE_THEME[to].icon;
    return (
      <button
        type="button" onClick={() => onStageGo(to)}
        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-extrabold shadow-lg transition-[transform,background-color] duration-150 ease-out hover:bg-white/90 active:scale-[0.97]"
        style={{ color: STAGE_THEME[to].deep }}
      >
        <Icon className="h-[18px] w-[18px]" /> {label}
      </button>
    );
  };
  const now = new Date();
  const month = now.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const days = thisWeek(locale);

  /*
   * Whose vaccination to show depends on whose stage it is. A parent of a
   * young child was being shown the mother's seasonal flu jab, which is real
   * but is not the thing they opened this screen for; and on the pregnancy
   * and planning heroes the reverse would be true. Falls back to the other
   * subject rather than showing nothing.
   */
  const wantSubject = stage === 'parent' || stage === 'new-mother' ? 'child' : 'mother';
  const outstanding = vaccinations
    .filter((v) => v.status !== 'done')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const forChild = wantSubject === 'child';
  const nextDue = outstanding.find((v) => v.subject === wantSubject
    && (!forChild || !v.childId || v.childId === child?.child.id)) ?? (forChild ? undefined : outstanding[0]);
  const childVaccine = nextDue ? savedName(t, nextDue.name).split(' ')[0] : child?.child ? t(nextVisit(child.child.dob)) : '—';

  /* ------------------------------------------------------- pregnant */
  if (stage === 'pregnant' && pregnancy) {
    // from 37 weeks the birth may be any day, so that comes before editing a date
    const left = Math.round((Date.parse(pregnancy.edd) - Date.parse(now.toLocaleDateString('en-CA'))) / 86400000);
    const anyDay = left <= 21;
    return (
      <Shell
        stage="pregnant"
        month={month}
        days={days}
        badge={t('hero.trimester', { trimester: pregnancy.trimester })}
        footer={(
          <>
            {left < 0
              ? <div className="text-lg font-extrabold">{t('stage.ask.arrived')}</div>
              : <div className="text-sm text-white/85">{(lang === 'bn' && pregnancy.weekNoteBn) || pregnancy.weekNote}</div>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {changed}
              {/* her doctor's date is the doctor's to change */}
              {anyDay && !pregnancy.eddByDoctor && link(t('hero.editDueDate'), onEditDates)}
              {anyDay && next('new-mother', t('stage.hero.born'))}
              {!anyDay && !pregnancy.eddByDoctor && (
                <button
                  onClick={onEditDates}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-rose-600 shadow-lg transition hover:bg-white/90"
                >
                  <CalendarDays className="h-[18px] w-[18px]" />{' '}{t('hero.editDueDate')}
                </button>
              )}
            </div>
          </>
        )}
      >
        <div className="mt-6"><PregnancyArc pregnancy={pregnancy} /></div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Tile
            icon={CalendarDays}
            label={pregnancy.eddByDoctor ? t('hero.edd') : t('hero.dueDate')}
            value={dueDay(pregnancy, locale)}
            note={pregnancy.eddByDoctor
              ? (pregnancy.eddDoctor ? t('hero.eddBy', { name: pregnancy.eddDoctor }) : t('hero.eddByDoctor'))
              : undefined}
          />
          <Tile icon={Clock} label={t('hero.daysToGo')} value={String(pregnancy.daysLeft)} />
          <Tile icon={Ruler} label={t('hero.babyLength')} value={pregnancy.babySize.length} />
          <Tile icon={Scale} label={t('hero.babyWeight')} value={pregnancy.babySize.weight} />
          {weightGain
            ? <Tile icon={TrendingUp} label={t('hero.youHaveGained')} value={t('hero.kg', { gainedKg: weightGain.gainedKg })} />
            : <Tile icon={Syringe} label={t('hero.nextVaccination')} value={nextDue ? nextDue.name : '—'} />}
        </div>
      </Shell>
    );
  }

  /*
   * Pregnant, but no dates yet — or not loaded yet. Both used to fall through
   * to the child card at the bottom, so a pregnant mother was told "Growing
   * up — Add your child".
   */
  if (stage === 'pregnant') {
    return (
      <Shell
        stage="pregnant"
        month={month}
        days={days}
        badge={t('hero.yourPregnancy')}
        footer={pregnancyLoaded ? (
          <>
            <div className="text-sm text-white/85">
              {t('hero.yourWeekDueDate')}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {changed}
              <button
                onClick={onEditDates}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-rose-600 shadow-lg transition hover:bg-white/90"
              >
                <CalendarDays className="h-[18px] w-[18px]" />{' '}{t('hero.addYourDates')}
              </button>
            </div>
          </>
        ) : null}
      >
        <div className="mt-7 text-center" aria-busy={!pregnancyLoaded}>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
            {pregnancyLoaded ? t('hero.oneDateToGo') : t('hero.loadingYourPregnancy')}
          </div>
          <div className="mt-2 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {pregnancyLoaded ? t('hero.whenDidYourLast') : '…'}
          </div>
          {pregnancyLoaded && (
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-white/90">
              {t('hero.addTheFirstDay')}
            </p>
          )}
        </div>
      </Shell>
    );
  }

  /* ----------------------------------------------------------- loss */
  if (stage === 'loss') {
    return (
      <Shell
        stage="loss"
        month={month}
        days={days}
        badge={t('hero.loss.badge')}
        footer={(
          <>
            <div className="max-w-md text-sm text-white/90">{t('hero.loss.reminders')}</div>
            <button
              onClick={onReminders}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-ink shadow-lg transition hover:bg-white/90"
            >
              <CalendarDays className="h-[18px] w-[18px]" /> {t('hero.loss.remindersButton')}
            </button>
          </>
        )}
      >
        <div className="mt-7 text-center">
          <div className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{t('hero.loss.title')}</div>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-white/95">{t('hero.loss.body')}</p>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Tile icon={Stethoscope} label={t('hero.loss.check')} value={t('hero.loss.checkWhen')} />
          <Tile icon={Moon} label={t('hero.loss.rest')} value={t('hero.loss.restHow')} />
          <a href="tel:09612119911" className="rounded-2xl transition hover:bg-white/10">
            <Tile icon={Phone} label={t('hero.loss.talk')} value="09612-119911" />
          </a>
        </div>
      </Shell>
    );
  }

  /* -------------------------------------------------------- planning */
  if (stage === 'planning') {
    return (
      <Shell
        stage="planning"
        month={month}
        days={days}
        badge={t('hero.gettingReady')}
        footer={(
          <>
            <div className="text-sm text-white/85">
              {t('hero.theThingsWorthSorting')}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {link(t('hero.updateYourDetails'), onEditDates)}
              {next('pregnant', t('stage.pregnant.label'))}
            </div>
          </>
        )}
      >
        <div className="mt-7 text-center">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
            {t('hero.planningAPregnancy')}
          </div>
          <div className="mt-2 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {t('hero.folicAcidStartingNow')}
          </div>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-white/90">
            {t('hero.400GADay')}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile icon={Apple} label={t('hero.folicAcid')} value={t('hero.400GDay')} />
          {weightGain
            ? <Tile icon={Scale} label={t('hero.yourBmi')} value={`${weightGain.bmi}`} />
            : <Tile icon={Scale} label={t('hero.yourBmi')} value={t('hero.addWeight')} />}
          <Tile
            icon={Syringe}
            label={t('hero.beforeConceiving')}
            value={nextDue ? savedName(t, nextDue.name).split(' ')[0] : t('hero.checkImmunity')}
          />
          <Tile icon={HeartPulse} label={t('hero.track')} value={t('hero.bpWeight')} />
        </div>
      </Shell>
    );
  }

  /* ----------------------------------------------------- new mother */
  if (stage === 'new-mother') {
    const daysOld = child?.child
      ? Math.max(0, Math.floor((Date.now() - new Date(`${child.child.dob}T00:00:00`).getTime()) / 86400000))
      : null;
    const weeksOld = daysOld === null ? null : Math.floor(daysOld / 7);

    return (
      <Shell
        stage="new-mother"
        month={month}
        days={days}
        badge={weeksOld !== null && weeksOld < 6 ? t('hero.fourthTrimester') : t('hero.afterTheBirth')}
        footer={(
          <>
            <div className="text-sm text-white/85">
              {t('hero.yourRecoveryMattersAs')}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {changed}
              {daysOld !== null && daysOld >= 365 ? next('parent', t('stage.hero.year')) : (
                <button
                  onClick={onEditDates}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-emerald-600 shadow-lg transition hover:bg-white/90"
                >
                  <Baby className="h-[18px] w-[18px]" />{' '}{t('hero.update', { x: child?.child?.name ?? 'baby' })}
                </button>
              )}
            </div>
          </>
        )}
      >
        <div className="mt-7 text-center">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
            {child?.child ? child.child.name : t('hero.yourBaby')}
          </div>
          {weeksOld !== null ? (
            <div className="flex items-end justify-center gap-1.5 leading-none">
              <span className="text-5xl font-extrabold tracking-tight sm:text-6xl">{weeksOld === 0 ? daysOld : weeksOld}</span>
              <span className="pb-1 text-base font-bold text-white/80">
                {weeksOld === 0 ? (daysOld === 1 ? t('hero.dayOld') : t('hero.daysOld')) : weeksOld === 1 ? t('hero.weekOld') : t('hero.weeksOld')}
              </span>
            </div>
          ) : (
            <div className="mt-2 text-2xl font-extrabold">{t('hero.addYourBabysBirthday')}</div>
          )}
          {weeksOld !== null && weeksOld < 8 && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-md">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {daysOld !== null && daysOld < 14
                ? t('hero.checkUpsForYou')
                : t('hero.yourSixWeekCheck')}
            </div>
          )}
        </div>

        {/*
          Fluid and energy are targets, not measurements — but they were fixed
          at "3 L" and "+450 kcal", which are the breastfeeding figures. Shown
          to a mother feeding formula they are simply wrong: she has no extra
          requirement at all. Onboarding asks how she feeds and now stores it,
          so the tiles follow the answer, and say they are unknown rather than
          guessing when she has not given one.
        */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile
            icon={Droplets}
            label={t('hero.fluidADay')}
            value={child?.child.feeding === 'breastfeeding' ? '3 L'
              : child?.child.feeding === 'mixed' ? '2.5 L'
                : child?.child.feeding === 'formula' ? '2 L' : '—'}
          />
          <Tile
            icon={Apple}
            label={t('hero.extraEnergy')}
            value={child?.child.feeding === 'breastfeeding' ? t('hero.450Kcal')
              : child?.child.feeding === 'mixed' ? t('hero.250Kcal')
                : child?.child.feeding === 'formula' ? t('hero.noneNeeded') : '—'}
          />
          <Tile
            icon={Syringe}
            label={t('hero.nextVaccination')}
            value={childVaccine}
          />
          <Tile
            icon={Baby}
            label={t('hero.milestones')}
            value={child?.milestones.length ? `${child.milestones.filter((m) => m.achieved).length}/${child.milestones.length}` : '—'}
          />
        </div>
      </Shell>
    );
  }

  /* --------------------------------------------------------- parent */
  const weight = child?.percentile?.measures?.find((m) => m.key === 'weight' && m.available);

  return (
    <Shell
      stage="parent"
      month={month}
      days={days}
      badge={t('hero.growingUp')}
      footer={(
        <>
          <div className="text-sm text-white/85">
            {t('hero.growthIsADirection')}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {changed}
            <button
              onClick={onEditDates}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-peach-600 shadow-lg transition hover:bg-white/90"
            >
              <Ruler className="h-[18px] w-[18px]" />{' '}{t('hero.addAMeasurement')}
            </button>
          </div>
        </>
      )}
    >
      <div className="mt-7 text-center">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
          {child?.child ? child.child.name : t('hero.yourChild')}
        </div>
        {child?.child ? (
          <div className="mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">
            {lang === 'bn' ? savedName(t, child.child.agePretty) : child.child.agePretty}
          </div>
        ) : (
          <div className="mt-2 text-2xl font-extrabold">{t('hero.addYourChild')}</div>
        )}
        {weight && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/95 backdrop-blur-md">
            <TrendingUp className="h-3.5 w-3.5" />
            {t('hero.weightOnTheCentile', { x: lang === 'bn' ? savedName(t, weight.centileLabel ?? ord(Number(weight.centile))) : weight.centileLabel ?? ord(Number(weight.centile)), x2: lang === 'bn' ? savedName(t, weight.band?.label ?? '') : weight.band?.label.toLowerCase() ?? '' })}
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={Scale} label={t('hero.weight')} value={weight ? t('hero.kg2', { value: weight.value ?? '' }) : '—'} />
        <Tile
          icon={Ruler}
          label={t('hero.height')}
          value={(() => {
            const h = child?.percentile?.measures?.find((m) => m.key === 'height' && m.available);
            return h ? t('hero.cm', { value: h.value ?? '' }) : '—';
          })()}
        />
        <Tile
          icon={Syringe}
          label={t('hero.nextVaccination')}
          value={childVaccine}
        />
        <Tile
          icon={Baby}
          label={t('hero.milestones')}
          value={child?.milestones.length ? `${child.milestones.filter((m) => m.achieved).length}/${child.milestones.length}` : '—'}
        />
      </div>
    </Shell>
  );
}
