import { Fragment, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useT } from '@/i18n';
import type { StageResult } from '@/lib/api';
import { wordsEnd, written } from './lettering';
import { momentFor, workLines } from './moments';
import { STAGE_THEME, type KnownStage } from './theme';

/*
 * What happens between saying "my baby has arrived" and a dashboard that knows
 * it: a sentence or two for her, then the work, then a welcome.
 *
 * All of it moves in CSS (index.css, "from stage to stage"). The whole page is
 * drawn anew behind these screens, charts included, and motion driven by
 * script would stutter through exactly these seconds.
 */

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One or two sentences rise out of a blur in the middle of the box, stay, and go. */
export function Moment({ result, hadChild, onDone }: { result: StageResult; hadChild: boolean; onDone: () => void }) {
  const { t } = useT();
  const [leaving, setLeaving] = useState(false);
  const theme = STAGE_THEME[result.to];
  const quiet = result.to === 'loss';
  const [first, second] = momentFor(result, hadChild);

  useEffect(() => {
    const go = window.setTimeout(() => setLeaving(true), quiet ? 8200 : 6600);
    return () => window.clearTimeout(go);
  }, [quiet]);
  useEffect(() => {
    if (!leaving) return undefined;
    const end = window.setTimeout(onDone, still() ? 200 : 650);
    return () => window.clearTimeout(end);
  }, [leaving, onDone]);

  return (
    <div
      className={`flex min-h-[340px] flex-col items-center justify-center px-7 pb-16 pt-14 text-center sm:px-10 ${leaving ? 'stage-leave' : ''}`}
      style={{ color: theme.deep }}
      aria-live="polite"
    >
      <p className={`stage-rise text-balance ${written(t(first), 'text-[31px] font-semibold leading-[1.22] sm:text-[35px]', 'text-[23px] font-extrabold leading-[1.45] tracking-tight sm:text-[26px]')}`}>{t(first)}</p>
      <p className="stage-rise stage-rise-2 mt-5 text-balance text-[17px] font-semibold leading-relaxed opacity-90 sm:text-[18px]">{t(second)}</p>
      <Skip onClick={() => setLeaving(true)} />
    </div>
  );
}

const LINE_MS = 1350;

/** The work: what is being looked at, one line after another, and a line that fills below. */
export function Working({ result, ready, onDone }: {
  result: StageResult;
  /** the new page is there: the line does not reach its end before it is */
  ready: boolean;
  onDone: () => void;
}) {
  const { t, locale } = useT();
  const theme = STAGE_THEME[result.to];
  const [lines] = useState(() => workLines(result, t, locale));
  const [i, setI] = useState(0);
  const [begun, setBegun] = useState(false);
  const [late, setLate] = useState(false);
  const last = i >= lines.length - 1;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setBegun(true));
    // a slow network must not keep her here: the page behind goes on loading by itself
    const enough = window.setTimeout(() => setLate(true), lines.length * LINE_MS + 6000);
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(enough); };
  }, [lines.length]);
  useEffect(() => {
    if (last) return undefined;
    const next = window.setTimeout(() => setI((v) => v + 1), LINE_MS);
    return () => window.clearTimeout(next);
  }, [i, last]);

  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!last || full || !(ready || late)) return undefined;
    const fill = window.setTimeout(() => setFull(true), LINE_MS - 300);
    return () => window.clearTimeout(fill);
  }, [last, ready, late, full]);
  useEffect(() => {
    if (!full) return undefined;
    const end = window.setTimeout(onDone, 620);
    return () => window.clearTimeout(end);
  }, [full, onDone]);

  return (
    <div className="stage-in flex min-h-[340px] flex-col items-center justify-center px-7 py-12 text-center sm:px-10">
      <div className="grid min-h-[64px] place-items-center" role="status">
        <p
          key={i}
          className="stage-line text-balance bg-clip-text text-[18px] font-extrabold leading-relaxed tracking-tight text-transparent sm:text-[20px]"
          style={{ backgroundImage: `linear-gradient(100deg, ${theme.deep} 38%, ${theme.mid} 50%, ${theme.deep} 62%)` }}
        >
          {lines[i]}
        </p>
      </div>
      <div className="mt-6 h-[5px] w-full max-w-[260px] overflow-hidden rounded-full" style={{ background: `${theme.mid}33` }}>
        <div
          className="h-full w-full origin-left rounded-full"
          style={{
            background: theme.deep,
            transform: `scaleX(${full ? 1 : begun ? 0.9 : 0.02})`,
            transition: full ? 'transform 480ms cubic-bezier(0.23, 1, 0.32, 1)' : `transform ${lines.length * LINE_MS}ms cubic-bezier(0.4, 0.1, 0.4, 1)`,
          }}
        />
      </div>
    </div>
  );
}

/** One word after another, each rising out of a blur. */
function Words({ text, from, gap, big = false }: { text: string; from: number; gap: number; big?: boolean }) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <Fragment key={`${i}-${word}`}>
          {i > 0 && ' '}
          <span className={big ? 'stage-word stage-word-big' : 'stage-word'} style={{ animationDelay: `${from + i * gap}ms` }}>{word}</span>
        </Fragment>
      ))}
    </>
  );
}

/** The whole screen in the colour of her new stage. She goes on when she is ready to. */
export function Welcome({ result, week, childName, onDone }: {
  result: StageResult;
  week: number | null;
  childName: string | null;
  onDone: () => void;
}) {
  const { t, locale } = useT();
  const to = result.to as Exclude<KnownStage, 'loss'>;
  const theme = STAGE_THEME[to];
  const Icon = theme.icon;
  const { reminders } = result.carried;
  const about = to === 'pregnant' && week !== null
    ? t('stage.welcome.week', { week: week.toLocaleString(locale) })
    : to !== 'planning' && to !== 'pregnant' && childName ? t('stage.welcome.with', { name: childName }) : null;
  const hello = t('stage.welcome.to');
  const name = t(`stage.welcome.${to}`);
  const line = t(to === 'pregnant' && week === null ? 'stage.welcome.pregnant.noDates' : `stage.welcome.${to}.line`);
  // each begins as the one before it ends: the greeting, the stage, who, and what is ready
  const nameAt = wordsEnd(hello, 700, 90) + 260;
  const aboutAt = wordsEnd(name, nameAt, 240) + 420;
  const lineAt = about ? aboutAt + 220 : aboutAt;
  const goAt = wordsEnd(line, lineAt, 45) + 260;

  return (
    <div className="stage-bloom fixed inset-0 overflow-y-auto text-white" style={{ background: theme.full }}>
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
      </div>
      <div className="relative mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center px-6 py-14 text-center">
        <div className="relative mb-14 grid h-28 w-28 flex-none place-items-center">
          <span aria-hidden className="stage-ring absolute inset-0 rounded-full border border-white/45" />
          <span aria-hidden className="stage-ring stage-ring-2 absolute inset-0 rounded-full border border-white/45" />
          <span className="stage-step grid h-24 w-24 place-items-center rounded-full bg-white/20 ring-1 ring-white/40">
            <Icon className="h-11 w-11" strokeWidth={1.6} />
          </span>
        </div>
        <p className="text-[15px] font-bold text-white/95"><Words text={hello} from={700} gap={90} /></p>
        <h2 className={`mt-5 text-balance ${written(name, 'text-[48px] font-semibold leading-[1.1] sm:text-[68px]', 'text-[38px] font-extrabold leading-[1.25] tracking-tight sm:text-[52px]')}`}>
          <Words text={name} from={nameAt} gap={240} big />
        </h2>
        {about && <p className="stage-step mt-5 rounded-full bg-white/20 px-4 py-1.5 text-[14px] font-bold" style={{ animationDelay: `${aboutAt}ms` }}>{about}</p>}
        <p className="mt-6 max-w-md text-pretty text-[16px] font-medium leading-relaxed"><Words text={line} from={lineAt} gap={45} /></p>
        <button
          type="button" onClick={onDone} autoFocus
          className="stage-step mt-10 inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-white px-8 text-[16px] font-extrabold shadow-lg outline-none transition-transform duration-150 ease-out focus-visible:ring-4 focus-visible:ring-white/50 active:scale-[0.97]"
          style={{ color: theme.deep, animationDelay: `${goAt}ms` }}
        >
          {t('stage.welcome.go')} <ArrowRight className="h-5 w-5" />
        </button>
        <p className="stage-step mt-6 max-w-sm text-[13px] font-medium leading-relaxed text-white/95" style={{ animationDelay: `${goAt + 120}ms` }}>
          {t('stage.welcome.kept')}
          {reminders > 0 && <> {t('stage.welcome.reminders', { n: reminders.toLocaleString(locale) })}</>}
        </p>
      </div>
    </div>
  );
}

function Skip({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button" onClick={onClick}
      className="stage-skip absolute bottom-3 right-3 min-h-[40px] rounded-xl px-3.5 text-[12.5px] font-bold opacity-70 transition-opacity hover:opacity-100"
    >
      {t('stage.skip')}
    </button>
  );
}
