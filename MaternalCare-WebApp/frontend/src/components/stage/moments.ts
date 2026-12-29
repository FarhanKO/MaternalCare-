import type { TFn, TKey } from '@/i18n';
import type { StageResult } from '@/lib/api';

/**
 * The words she reads right after a change: one or two sentences, for where
 * she is now and where she has come from. A second baby is not greeted like a
 * first one, and a pregnancy after a loss is not only joy.
 */
export function momentFor(r: StageResult, hadChild: boolean): [TKey, TKey] {
  const which = r.to === 'pregnant'
    ? r.from === 'loss' ? 'pregnantAfterLoss' : hadChild ? 'pregnantAgain' : 'pregnant'
    : r.to === 'new-mother' ? (hadChild ? 'newMotherAgain' : 'newMother')
      : r.to === 'planning' ? (r.from === 'loss' ? 'planningAfterLoss' : 'planning')
        : r.to === 'loss' ? 'loss' : 'parent';
  return [`stage.moment.${which}.1`, `stage.moment.${which}.2`];
}

/** What is said to be going on is going on: the counts are hers, and a line with nothing in it is left out. */
export function workLines(r: StageResult, t: TFn, locale: string): string[] {
  const n = (v: number) => v.toLocaleString(locale);
  const { readings, days, files } = r.carried;
  return [
    t('stage.work.look'),
    readings > 1 && t('stage.work.readings', { n: n(readings) }),
    days > 1 && t('stage.work.days', { n: n(days) }),
    files > 1 && t('stage.work.files', { n: n(files) }),
    t('stage.work.rules'),
    t('stage.work.page'),
  ].filter((l): l is string => Boolean(l));
}
