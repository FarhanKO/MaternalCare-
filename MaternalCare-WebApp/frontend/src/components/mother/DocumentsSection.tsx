import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, FileText, Image as ImageIcon, ImageOff, Pill, Stethoscope, TestTube,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { Reveal } from '@/components/ui/Reveal';
import { AddFiles } from '@/components/ui/AddFiles';
import { DocumentViewer } from '@/components/mother/DocumentViewer';
import { PrescriptionCheck, ReadingOffer, type Checked } from '@/components/mother/PrescriptionCheck';
import { TakenFrom } from '@/components/mother/PrescriptionTaken';
import { ReportReadings, ReportTakenFrom, useReportState } from '@/components/mother/ReportReadings';
import { useT } from '@/i18n';
import { PRESCRIPTION_SAVED, type RxStatus } from '@/data/prescription';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import { FileImage } from '@/components/ui/FileImage';
import { detectDate } from '@/lib/fileDate';
import {
  DOC_META, groupByDate, type CareDocument, type DocumentKind,
} from '@/data/care';

const KIND_ICON = { prescription: Pill, report: TestTube };
const KIND_TINT = { prescription: '#8b7bf3', report: '#22b8c4' };

/**
 * A readable first guess at the title, from the file name. The date is shown
 * in its own field, so strip it out rather than repeating it in the label.
 */
function titleFromName(name: string) {
  // \b is no use here: `_` counts as a word character, so it never fires
  // against `report_2026-03-15`. Guard on digits instead.
  const base = name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/(?<!\d)20\d{2}[-_.]\d{1,2}[-_.]\d{1,2}(?!\d)/g, ' ')     // 2026-03-15
    .replace(/(?<!\d)\d{1,2}[-_./]\d{1,2}[-_./]20\d{2}(?!\d)/g, ' ') // 15-03-2026
    .replace(/(?<!\d)20\d{6}(?!\d)/g, ' ')                             // 20260315
    .replace(/(?<!\d)\d{6}(?!\d)/g, ' ')                               // a bare time stamp
    .replace(/[_-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // camera names like "IMG 20260315 101500" say nothing worth showing
  if (!base || /^(img|dsc|photo|scan|document)\b/i.test(base) || /^[\d\s]+$/.test(base)) return '';
  return base.slice(0, 60);
}

/* --------------------------------------------------------------- timeline */

function Timeline({
  docs, onOpen,
}: { docs: CareDocument[]; onOpen: (d: CareDocument) => void }) {
  const { t, locale } = useT();
  const years = useMemo(() => groupByDate(docs, locale), [docs]);
  // the newest year is open; older ones fold away so a long history stays short
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-4">
      {years.map((y, yi) => {
        const shut = collapsed[y.year] ?? yi > 0;
        return (
          <div key={y.year}>
            <button
              onClick={() => setCollapsed((c) => ({ ...c, [y.year]: !shut }))}
              className="flex w-full items-center gap-2 rounded-xl px-1 py-1 text-left transition hover:bg-white/50"
            >
              <ChevronDown className={cn('h-4 w-4 flex-none text-ink-faint transition-transform',
                shut && '-rotate-90')} />
              <span className="text-sm font-extrabold tracking-tight text-ink">{y.year}</span>
              <span className="text-[11px] font-semibold text-ink-faint">
                {t('docs.item', { n: y.count, x: y.count === 1 ? '' : 's' })}
              </span>
              <span className="ml-1 h-px flex-1 bg-ink/10" />
            </button>

            <AnimatePresence initial={false}>
              {!shut && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="space-y-3 pt-2">
                    {y.months.map((m) => (
                      <div key={m.key}>
                        <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                          {m.label} · {m.count}
                        </div>

                        {/* one rail down the month, a node per day */}
                        <div className="mt-1.5 space-y-2.5 border-l border-ink/10 pl-4">
                          {m.days.map((d) => (
                            <div key={d.day} className="relative">
                              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-brand-400" />
                              <div className="text-[11px] font-bold text-ink-soft">{d.label}</div>

                              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {d.items.map((doc) => {
                                  const Icon = KIND_ICON[doc.kind];
                                  const isImage = doc.mime.startsWith('image/');
                                  return (
                                    <button
                                      key={doc.id}
                                      onClick={() => onOpen(doc)}
                                      className="group flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/60 p-2 text-left transition hover:bg-white"
                                    >
                                      {/* a row whose bytes are gone says so, rather than
                                          drawing the browser's torn-page icon */}
                                      <span className={cn(
                                        'grid h-12 w-12 flex-none place-items-center overflow-hidden rounded-xl',
                                        doc.available === false ? 'bg-amber-500/15 text-amber-600' : 'bg-ink/5',
                                      )}>
                                        {doc.available === false ? (
                                          <ImageOff className="h-5 w-5" />
                                        ) : isImage ? (
                                          <FileImage path={doc.url} alt=""
                                            className="h-full w-full object-cover" loading="lazy" />
                                        ) : (
                                          <FileText className="h-5 w-5 text-ink-faint" />
                                        )}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[12px] font-bold text-ink">
                                          {doc.title}
                                        </span>
                                        <span className="flex flex-wrap items-center gap-x-1.5 text-[10px] font-semibold text-ink-faint">
                                          <Icon className="h-3 w-3" style={{ color: KIND_TINT[doc.kind] }} />
                                          {doc.uploadedBy !== 'mother' && (
                                            <span className="text-peach-700">{doc.uploadedBy}</span>
                                          )}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------- prescriptions */

/**
 * Adding prescriptions: under each picture, what AI read off it for her to
 * check, when her plan has it and she has said yes. Without that they are
 * filed like any other paper.
 */
function AddPrescriptions({ onUploaded, ...box }: { onUploaded: () => void; label: string; hint: string; noun: string; placeholder: string }) {
  const { t } = useT();
  const [status, setStatus] = useState<RxStatus>('off');
  const [checked, setChecked] = useState<Record<string, Checked>>({});
  /** she would rather not wait for the reading */
  const [skip, setSkip] = useState(false);
  const added = useRef<string[]>([]);

  useEffect(() => { api.getRxState().then((s) => setStatus(s.status)).catch(() => { /* files can still be added */ }); }, []);

  const all = Object.values(checked);
  const hold = all.some((c) => c.missing) ? t('rx.hold.missing')
    : !skip && all.some((c) => c.busy) ? (
      <>{t('rx.hold.reading')}{' '}
        <button type="button" onClick={() => setSkip(true)} className="font-bold text-brand-700 underline underline-offset-2">{t('rx.hold.skip')}</button></>
    ) : null;

  return (
    <AddFiles
      {...box}
      submit={{ idle: t('docs.addToRecord'), busy: t('docs.adding') }}
      titleFor={titleFromName}
      dateFor={detectDate}
      onReview={(on) => { if (!on) setSkip(false); }}
      hold={hold}
      below={status === 'ok' ? (f, setDate) => (
        <PrescriptionCheck dataUrl={f.dataUrl} takenOn={f.takenOn}
          onDate={(d) => setDate(d, t('rx.dateFrom'))}
          onChange={(c) => setChecked((now) => {
            if (c) return { ...now, [f.key]: c };
            const { [f.key]: _gone, ...rest } = now;
            return rest;
          })} />
      ) : undefined}
      save={async (f, key) => {
        const taken = checked[key]?.taken ?? undefined;
        const { document } = await api.addPrescription({ ...f, title: f.title || t(DOC_META.prescription.label), tz: new Date().getTimezoneOffset(), taken });
        if (taken) added.current.push(document.id);
      }}
      onSaved={() => {
        const ids = added.current;
        added.current = [];
        onUploaded();
        api.getRxState().then((s) => setStatus(s.status)).catch(() => { /* as it was */ });
        // the dashboard shows her what was taken, and loads her reminders again
        if (ids.length) window.dispatchEvent(new CustomEvent(PRESCRIPTION_SAVED, { detail: ids }));
      }}
    >
      <ReadingOffer of="rx" status={status} onAllow={async () => { await api.setRxConsent(true); setStatus((await api.getRxState()).status); }} />
    </AddFiles>
  );
}

/**
 * Adding reports. They are filed first; on Care Plus, once she has said yes,
 * the ones added together are then read together, while she does something else.
 */
function AddReports({ onUploaded, ...box }: { onUploaded: () => void; label: string; hint: string; noun: string; placeholder: string }) {
  const { t } = useT();
  const { state, load } = useReportState();
  const status = state?.status ?? 'off';
  const added = useRef<string[]>([]);

  return (
    <>
      {state && <ReportReadings readings={state.readings} reload={load} />}
      <AddFiles
        {...box}
        submit={{ idle: t('docs.addToRecord'), busy: t('docs.adding') }}
        titleFor={titleFromName}
        dateFor={detectDate}
        save={async (f) => { added.current.push((await api.uploadDocument({ ...f, kind: 'report', title: f.title || t(DOC_META.report.label) })).id); }}
        onSaved={async () => {
          const ids = added.current;
          added.current = [];
          onUploaded();
          if (status !== 'ok') return;
          await api.readReports(ids).catch(() => { /* they are on her record all the same */ });
          await load();
        }}
      >
        {status === 'ok'
          ? <p className="mb-2 px-1 text-[12px] leading-relaxed text-ink-soft">{t('rr.together')}</p>
          : <ReadingOffer of="rr" status={status} onAllow={async () => { await api.setReportConsent(true); await load(); }} />}
      </AddFiles>
    </>
  );
}

/* ------------------------------------------------------------- one kind */

function KindPanel({
  kind, docs, onUploaded, onOpen,
}: {
  kind: DocumentKind;
  docs: CareDocument[];
  onUploaded: () => void;
  onOpen: (d: CareDocument) => void;
}) {
  const { t } = useT();
  const Icon = KIND_ICON[kind];
  const meta = DOC_META[kind];

  return (
    <GlassCard float className="p-5">
      {/* where the notification about a report leads, clear of the bar at the top */}
      <div id={`${kind}s`} className="flex scroll-mt-28 items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl"
          style={{ background: `${KIND_TINT[kind]}1f`, color: KIND_TINT[kind] }}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink">{t(meta.plural)}</div>
          <div className="text-[11px] text-ink-muted">{t(meta.hint)}</div>
        </div>
        <span className="ml-auto rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-bold text-ink-soft">
          {docs.length}
        </span>
      </div>

      <div className="mt-3">
        {kind === 'prescription' ? (
          <AddPrescriptions
            label={t('docs.add', { toLowerCase: t(meta.plural).toLowerCase() })}
            hint={t('docs.photographThePaperSlips')}
            noun={t(meta.label).toLowerCase()}
            placeholder={t('docs.eGIronTablets')}
            onUploaded={onUploaded}
          />
        ) : (
          <AddReports
            label={t('docs.add', { toLowerCase: t(meta.plural).toLowerCase() })}
            hint={t('docs.photosOrPdfsOf')}
            noun={t(meta.label).toLowerCase()}
            placeholder={t('docs.eGFullBlood')}
            onUploaded={onUploaded}
          />
        )}
      </div>

      <div className="mt-4">
        {docs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/15 px-3 py-5 text-center">
            <ImageIcon className="mx-auto h-5 w-5 text-ink-faint" />
            <p className="mt-1.5 text-[11px] font-semibold text-ink-muted">
              {t('docs.noAddedYet', { toLowerCase: t(meta.plural).toLowerCase() })}
            </p>
            <p className="mt-0.5 text-[10px] font-medium text-ink-faint">
              {t('docs.anythingYouAddIs')}
            </p>
          </div>
        ) : (
          <Timeline docs={docs} onOpen={onOpen} />
        )}
      </div>
    </GlassCard>
  );
}

/* ================================ section ================================ */

/** Where a mother keeps her prescriptions and reports, each on its own shelf. */
export function DocumentsSection() {
  const { t } = useT();
  const [docs, setDocs] = useState<CareDocument[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [open, setOpen] = useState<CareDocument | null>(null);

  const load = useCallback(async () => {
    try {
      setDocs((await api.getDocuments()).documents);
      setState('ready');
    } catch {
      setState('offline');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const prescriptions = docs.filter((d) => d.kind === 'prescription');
  const reports = docs.filter((d) => d.kind === 'report');
  const siblings = open ? docs.filter((d) => d.kind === open.kind) : [];

  const remove = async (doc: CareDocument) => {
    setOpen(null);
    setDocs((prev) => prev.filter((d) => d.id !== doc.id)); // optimistic
    try { await api.deleteDocument(doc.id); } finally { load(); }
  };

  return (
    <>
      <Reveal>
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/12 text-brand-600">
            <FileText className="h-[18px] w-[18px]" />
          </span>
          <div>
            <div className="text-sm font-bold text-ink">{t('docs.yourPrescriptionsReports')}</div>
            <div className="text-[11px] text-ink-muted">
              {t('docs.photographThemAsYou')}
            </div>
          </div>
        </div>
      </Reveal>

      {state === 'offline' ? (
        <GlassCard className="p-6 text-center">
          <Stethoscope className="mx-auto h-7 w-7 text-ink-faint" />
          <p className="mt-2 text-[12px] font-semibold text-ink-muted">
            {t('docs.cannotReachTheClinic')}
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Reveal>
            <KindPanel kind="prescription" docs={prescriptions} onUploaded={load} onOpen={setOpen} />
          </Reveal>
          <Reveal delay={0.08}>
            <KindPanel kind="report" docs={reports} onUploaded={load} onOpen={setOpen} />
          </Reveal>
        </div>
      )}

      <DocumentViewer
        doc={open}
        siblings={siblings}
        onClose={() => setOpen(null)}
        onSelect={setOpen}
        onDelete={remove}
        below={open?.uploadedBy !== 'mother' ? undefined : open.kind === 'report' ? <ReportTakenFrom documentId={open.id} /> : <TakenFrom documentId={open.id} />}
      />
    </>
  );
}
