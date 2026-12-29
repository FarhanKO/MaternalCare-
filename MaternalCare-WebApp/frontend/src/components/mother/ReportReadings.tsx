import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { DropButton } from '@/components/ui/DropButton';
import { REPORT_READY, REPORT_SAVED, type ReportFound, type ReportReading, type ReportState, type ReportTaken } from '@/data/reportReading';
import { savedName, useT, type TKey } from '@/i18n';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { todayISO } from '@/lib/fileDate';

/**
 * Test reports AI has read, or is reading, for her to put right.
 *
 * A report has many pages, so it is read after she has added it and she can
 * leave the page meanwhile. Nothing is used until she has checked the list. It
 * says what is on the paper and never what a result means.
 */

/** Her reports being read; asks again while one still is. */
export function useReportState() {
  const [state, setState] = useState<ReportState | null>(null);
  const load = useCallback(() => api.getReportState().then(setState).catch(() => { /* files can still be added */ }), []);
  useEffect(() => { void load(); }, [load]);
  const reading = state?.readings.some((r) => r.status === 'reading') ?? false;
  useEffect(() => {
    if (!reading) return undefined;
    const timer = setInterval(() => void load(), 6000);
    return () => clearInterval(timer);
  }, [reading, load]);
  const ready = state?.readings.filter((r) => r.status === 'ready').length;
  // the bell counts them too
  useEffect(() => { if (ready !== undefined) window.dispatchEvent(new CustomEvent(REPORT_READY, { detail: ready })); }, [ready]);
  return { state, load };
}

function Mark({ mark }: { mark: 'low' | 'high' | 'none' }) {
  const { t } = useT();
  if (mark === 'none') return null;
  return <span className="rounded-lg bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{t(`rr.mark.${mark}`)}</span>;
}

interface Row { n: number; value: string; log: boolean }

function CheckList({ id, found, onDone }: { id: string; found: ReportFound; onDone: (logged: number | null) => void }) {
  const { t, locale } = useT();
  const [on, setOn] = useState(found.on);
  const [rows, setRows] = useState<Row[]>(() => found.results.map((r, n) => ({ n, value: r.value, log: Boolean(r.measure) && !r.unclear })));
  const [findings, setFindings] = useState(() => found.findings.map((_, n) => n));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (n: number, to: Partial<Row>) => setRows((now) => now.map((r) => (r.n === n ? { ...r, ...to } : r)));
  const act = async (work: () => Promise<number | null>) => {
    setBusy(true);
    setError(null);
    try { onDone(await work()); } catch (err) { setError(err instanceof Error ? savedName(t, err.message) : t('rr.error')); setBusy(false); }
  };
  const logged = rows.filter((r) => r.log).length;
  const nothing = !rows.length && !findings.length;

  return (
    <div className="mt-2">
      <p className="text-[12px] leading-relaxed text-ink-soft">{t('rr.check')}</p>
      {found.forChild && <p className="mt-1.5 text-[12px] font-semibold leading-relaxed text-ink-soft">{t('rr.forChild')}</p>}
      <label className="mt-2 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-ink-soft">
        {t('rr.on')}
        <input type="date" value={on} max={todayISO()} onChange={(e) => setOn(e.target.value || found.on)}
          className="h-9 rounded-xl border border-ink/10 bg-white px-2.5 text-[12.5px] font-semibold text-ink outline-none focus:border-brand-400" />
      </label>

      {rows.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-label={t('rr.results')}>
          {rows.map((row) => {
            const r = found.results[row.n];
            return (
              <li key={row.n} className={cn('rounded-2xl bg-white/80 py-1.5 pl-3 pr-1 ring-1', r.unclear ? 'ring-amber-500/50' : 'ring-ink/[0.07]')}>
                <div className="flex items-start gap-1">
                  <div className="min-w-0 flex-1 pt-1.5">
                    <p className="break-words text-[12.5px] font-bold leading-snug text-ink">{r.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <input value={row.value} maxLength={80} onChange={(e) => change(row.n, { value: e.target.value })} aria-label={t('rr.value', { name: r.name })}
                        className="h-9 w-28 min-w-0 rounded-xl border border-ink/10 bg-white px-2.5 text-[13px] font-bold text-ink outline-none transition [field-sizing:content] focus:border-brand-400 sm:max-w-[16rem]" />
                      {r.unit && <span className="text-[12px] font-semibold text-ink-soft">{r.unit}</span>}
                      {/* a value she has changed is compared again when it is saved */}
                      {row.value === r.value && <Mark mark={r.mark} />}
                    </div>
                    {(r.range || r.on !== found.on) && (
                      <p className="mt-1 text-[11.5px] text-ink-muted">
                        {[r.range && t('rr.range', { range: r.range }), r.on !== found.on && new Date(`${r.on}T00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {r.unclear && <p className="mt-1 text-[11.5px] font-semibold text-amber-700">{t('rr.unclear')}</p>}
                    {r.measure && (
                      <button type="button" aria-pressed={row.log} onClick={() => change(row.n, { log: !row.log })}
                        className={cn('mb-1 mt-1.5 inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-left text-[12px] font-bold transition', row.log ? 'bg-brand-600 text-white' : 'bg-ink/[0.06] text-ink-soft hover:bg-ink/10')}>
                        <Activity className="h-3.5 w-3.5 flex-none" />{t(row.log ? 'rr.logOn' : 'rr.logOff')}
                      </button>
                    )}
                  </div>
                  <DropButton label={t('rx.drop', { name: r.name })} onClick={() => setRows((now) => now.filter((x) => x.n !== row.n))} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {findings.length > 0 && (
        <>
          <p className="mt-3 text-[11.5px] font-bold text-ink-soft">{t('rr.findings')}</p>
          <ul className="mt-1 space-y-1.5">
            {findings.map((n) => (
              <li key={n} className="flex items-start gap-1 rounded-2xl bg-white/80 py-1 pl-3 pr-1 ring-1 ring-ink/[0.07]">
                <span className="min-w-0 flex-1 break-words py-1.5 text-[12.5px] font-semibold leading-relaxed text-ink">{found.findings[n]}</span>
                <DropButton label={t('rx.drop', { name: found.findings[n] })} onClick={() => setFindings((now) => now.filter((x) => x !== n))} />
              </li>
            ))}
          </ul>
        </>
      )}

      {found.results.some((r) => r.mark !== 'none') && <p className="mt-2.5 text-[12px] leading-relaxed text-ink-soft">{t('rr.doctor')}</p>}
      {rows.some((r) => found.results[r.n].measure) && <p className="mt-1.5 text-[12px] font-semibold text-ink-soft" role="status">{logged ? t('rr.willLog', { n: logged.toLocaleString(locale) }) : t('rr.willLogNone')}</p>}
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-600">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || nothing}
          onClick={() => void act(async () => (await api.confirmReport(id, { on, results: rows, findings })).logged)}
          className="h-10 rounded-xl bg-brand-600 px-4 text-[12.5px] font-bold text-white transition hover:bg-brand-700 disabled:opacity-60">{t('rr.confirm')}</button>
        <button type="button" disabled={busy} onClick={() => void act(async () => { await api.dismissReport(id); return null; })}
          className="h-10 rounded-xl px-3 text-[12.5px] font-bold text-ink-soft transition hover:bg-ink/[0.06]">{t('rr.dismiss')}</button>
      </div>
    </div>
  );
}

const SAY = { nothing: 'rr.nothing', 'too-long': 'rr.tooLong', unavailable: 'rr.unavailable' } as const;

export function ReportReadings({ readings, reload }: { readings: ReportReading[]; reload: () => Promise<void> }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const again = async (id: string) => {
    setNote(null);
    const { status } = await api.readReportAgain(id).catch(() => ({ status: 'unavailable' }));
    if (status === 'limit') setNote(t('rr.limit'));
    await reload();
  };
  const done = async (logged: number | null) => {
    setOpen(null);
    setNote(logged === null ? null : logged ? t('rr.done', { n: logged.toLocaleString(locale) }) : t('rr.doneNone'));
    if (logged !== null) window.dispatchEvent(new Event(REPORT_SAVED));
    await reload();
  };

  return (
    <div aria-live="polite">
      {note && (
        <p className="mb-2.5 flex items-start gap-2 rounded-2xl bg-white/70 px-3 py-2.5 text-[12.5px] font-semibold leading-relaxed text-ink-soft">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-brand-600" />{note}
        </p>
      )}
      {readings.map((r) => (
        <section key={r.id} className="mb-2.5 rounded-2xl border border-brand-500/25 bg-brand-500/[0.07] p-3">
          <p className="truncate text-[11.5px] font-semibold text-ink-muted">{r.titles.join(', ')}</p>
          {r.status === 'reading' && (
            <p className="mt-1 flex items-start gap-2 text-[12.5px] font-semibold leading-relaxed text-ink-soft">
              <Loader2 className="mt-0.5 h-4 w-4 flex-none animate-spin text-brand-600 motion-reduce:animate-none" />{t('rr.reading')}
            </p>
          )}
          {r.status in SAY && (
            <div className="mt-0.5 flex items-start gap-1">
              <p className="min-w-0 flex-1 py-1.5 text-[12.5px] leading-relaxed text-ink-soft">
                {t(SAY[r.status as keyof typeof SAY] as TKey)}{' '}
                {r.status !== 'too-long' && <button type="button" onClick={() => void again(r.id)} className="font-bold text-brand-700 underline underline-offset-2">{t('rx.again')}</button>}
              </p>
              <DropButton label={t('common.close')} onClick={() => { void api.dismissReport(r.id).catch(() => { /* it stays */ }).then(reload); }} />
            </div>
          )}
          {r.status === 'ready' && r.found && (
            <>
              <div className="mt-1 flex items-center gap-2.5">
                <h3 className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-extrabold text-ink"><Sparkles className="h-4 w-4 flex-none text-brand-600" />{t('rr.ready')}</h3>
                <button type="button" aria-expanded={open === r.id} onClick={() => { setNote(null); setOpen(open === r.id ? null : r.id); }}
                  className="h-9 flex-none rounded-xl bg-brand-600 px-3.5 text-[12px] font-bold text-white transition hover:bg-brand-700">{t(open === r.id ? 'rr.later' : 'rr.open')}</button>
              </div>
              {open === r.id && <CheckList id={r.id} found={r.found} onDone={(n) => void done(n)} />}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

/** Beside one report: what she confirmed from it, or nothing. */
export function ReportTakenFrom({ documentId }: { documentId: string }) {
  const { t, locale } = useT();
  const [taken, setTaken] = useState<ReportTaken | null>(null);
  useEffect(() => {
    let gone = false;
    setTaken(null);
    api.getTakenFromReport(documentId).then((r) => { if (!gone) setTaken(r); }).catch(() => { /* the picture is what matters here */ });
    return () => { gone = true; };
  }, [documentId]);
  if (!taken) return null;
  return (
    <section className="mx-auto mt-4 max-w-xl rounded-3xl bg-white/70 p-4">
      <h3 className="text-[14px] font-extrabold text-ink">{t('rr.from')}</h3>
      <p className="text-[12px] text-ink-muted">{new Date(`${taken.on}T00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <ul className="mt-2 divide-y divide-ink/[0.07]">
        {taken.results.map((r, n) => (
          <li key={n} className="py-2 text-[13px] text-ink">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">{r.name}:</span> <span className="font-bold">{r.value} {r.unit}</span> <Mark mark={r.mark} /></span>
            {(r.range || r.logged) && <span className="block text-[11.5px] text-ink-muted">{[r.range && t('rr.range', { range: r.range }), r.logged && t('rr.logged')].filter(Boolean).join(' · ')}</span>}
          </li>
        ))}
        {taken.findings.map((f) => <li key={f} className="py-2 text-[13px] leading-relaxed text-ink">{f}</li>)}
      </ul>
    </section>
  );
}
