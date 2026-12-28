import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText, FolderOpen, ImageOff, Pill, Stethoscope, TestTube, Upload,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import { FileImage } from '@/components/ui/FileImage';
import { DocumentViewer } from '@/components/mother/DocumentViewer';
import { AddFiles } from '@/components/ui/AddFiles';
import { detectDate } from '@/lib/fileDate';
import {
  groupByDate, prettyDate, prettySize, type CareDocument, type DocumentKind,
} from '@/data/care';

const TABS: { key: DocumentKind | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'prescription', label: 'Prescriptions' },
  { key: 'report', label: 'Reports' },
];

const KIND_ICON = { prescription: Pill, report: TestTube };
const KIND_TINT = { prescription: '#8b7bf3', report: '#22b8c4' };

/** Filename → a first-guess title, the same way the mother's panel does it. */
const titleFromName = (name: string) =>
  name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'Untitled';

/**
 * The patient's record of paper: everything she has photographed, plus
 * anything the clinic has filed for her — newest first, grouped by the date on
 * the document rather than the day it was uploaded.
 *
 * This used to be a cramped footnote at the bottom of the record panel. It now
 * owns a pane of its own, because "what has she been prescribed, and what did
 * the last scan say" is usually the reason the record was opened at all.
 */
export function PatientFiles({
  patientId, patientName, onCount,
}: {
  patientId: string;
  patientName?: string;
  /** lets the panel's tab show a count without fetching twice */
  onCount?: (n: number) => void;
}) {
  const [docs, setDocs] = useState<CareDocument[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [tab, setTab] = useState<DocumentKind | 'all'>('all');
  const [open, setOpen] = useState<CareDocument | null>(null);

  /* what the clinician is in the middle of filing */
  const [filing, setFiling] = useState(false);
  const [kind, setKind] = useState<DocumentKind>('report');

  // without the "loading" screen: files that failed are still in the box below
  const refresh = useCallback(async () => {
    try {
      const { documents } = await api.getPatientDocuments(patientId);
      setDocs(documents);
      onCount?.(documents.length);
      setState('ready');
    } catch {
      setState('offline');
    }
  }, [patientId, onCount]);

  useEffect(() => { setState('loading'); void refresh(); }, [refresh]);

  const shown = useMemo(
    () => (tab === 'all' ? docs : docs.filter((d) => d.kind === tab)),
    [docs, tab],
  );
  const years = useMemo(() => groupByDate(shown), [shown]);

  const counts = {
    all: docs.length,
    prescription: docs.filter((d) => d.kind === 'prescription').length,
    report: docs.filter((d) => d.kind === 'report').length,
  };

  return (
    <div className="flex h-full flex-col">
      {/* while something is being filed it has the pane to itself: the picture
          has to be big enough to check */}
      {!filing && <>
      {/* filters */}
      {docs.length > 0 && (
        <div className="flex flex-none gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn('flex-1 rounded-xl px-2 py-2 text-[11.5px] font-bold ring-1 transition',
                tab === t.key
                  ? 'bg-peach-500/15 text-peach-700 ring-peach-500/25'
                  : 'bg-white/60 text-ink-muted ring-transparent hover:text-ink')}
            >
              {t.label}
              <span className="ml-1 font-semibold opacity-70">{counts[t.key]}</span>
            </button>
          ))}
        </div>
      )}

      {state === 'loading' && (
        <div className="py-8 text-center text-[12px] font-semibold text-ink-faint">Loading files…</div>
      )}
      {state === 'offline' && (
        <div className="py-8 text-center text-[12px] font-semibold text-ink-muted">
          Could not load this patient&apos;s files.
        </div>
      )}

      {state === 'ready' && docs.length === 0 && (
        <div className="rounded-3xl border border-dashed border-ink/15 px-4 py-8 text-center">
          <FolderOpen className="mx-auto h-7 w-7 text-ink-faint" />
          <p className="mt-2 text-[13px] font-bold text-ink-soft">Nothing filed yet</p>
          <p className="mx-auto mt-1 max-w-[16rem] text-[11.5px] font-medium leading-relaxed text-ink-muted">
            Prescriptions and results {patientName ? `${patientName.split(' ')[0]} photographs` : 'she photographs'}{' '}
            appear here automatically, newest first. You can also file one yourself below.
          </p>
        </div>
      )}

      {state === 'ready' && docs.length > 0 && shown.length === 0 && (
        <p className="mt-4 text-center text-[12px] font-semibold text-ink-muted">
          No {tab === 'prescription' ? 'prescriptions' : 'reports'} on this record.
        </p>
      )}

      {/* the timeline */}
      <div className="mt-3 flex-1 space-y-4 overflow-y-auto">
        {years.map((y) => (
          <div key={y.year}>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-extrabold text-ink">{y.year}</span>
              <span className="h-px flex-1 bg-ink/10" />
              <span className="text-[10px] font-bold text-ink-faint">{y.count}</span>
            </div>

            {y.months.map((m) => (
              <div key={m.key} className="mt-3">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-faint">
                  {m.label}
                </div>
                <div className="mt-2 space-y-3 border-l border-ink/10 pl-4">
                  {m.days.map((d) => (
                    <div key={d.day} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-peach-400" />
                      <div className="text-[11px] font-bold text-ink-soft">{prettyDate(d.day)}</div>
                      <div className="mt-1.5 space-y-2">
                        {d.items.map((doc) => {
                          const Icon = KIND_ICON[doc.kind];
                          const isImage = doc.mime.startsWith('image/');
                          return (
                            <button
                              key={doc.id}
                              onClick={() => setOpen(doc)}
                              className="flex w-full items-center gap-3 rounded-2xl border border-white/60 bg-white/60 p-2 text-left transition hover:bg-white"
                            >
                              <span className="grid h-14 w-14 flex-none place-items-center overflow-hidden rounded-xl bg-ink/5">
                                {isImage
                                  // eager: these are thumbnails inside a short scroll
                                  // pane, so deferring them just shows empty boxes
                                  ? doc.available === false
                                    ? <ImageOff className="h-5 w-5 text-amber-600" />
                                    : <FileImage path={doc.url} alt=""
                                      className="h-full w-full object-cover" />
                                  : <FileText className="h-5 w-5 text-ink-faint" />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px] font-bold text-ink">{doc.title}</span>
                                <span className="mt-0.5 flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-faint">
                                  <Icon className="h-3.5 w-3.5" style={{ color: KIND_TINT[doc.kind] }} />
                                  {prettySize(doc.size)}
                                </span>
                                <span className={cn(
                                  'mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                                  doc.uploadedBy === 'mother'
                                    ? 'bg-brand-500/10 text-brand-700'
                                    : 'bg-peach-500/12 text-peach-700',
                                )}>
                                  {doc.uploadedBy === 'mother'
                                    ? 'from the patient'
                                    : <><Stethoscope className="h-2.5 w-2.5" /> filed by {doc.uploadedBy}</>}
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
        ))}
      </div>

      </>}

      {/* filing something onto the record */}
      {state === 'ready' && (
        <div className={filing ? 'min-h-0 flex-1 overflow-y-auto' : 'mt-3 flex-none border-t border-white/50 pt-3'}>
          <AddFiles
            accent="peach"
            label="File results on this record"
            hint="Scans, lab results, or prescriptions you issued, several at once"
            noun="file"
            placeholder={kind === 'report' ? 'e.g. 32-week growth scan' : 'e.g. Iron + folate'}
            submit={{ idle: 'File on record', busy: 'Filing' }}
            titleFor={titleFromName}
            dateFor={detectDate}
            save={(f) => api.uploadPatientDocument(patientId, { ...f, kind, title: f.title || 'Untitled', uploadedBy: 'clinic' })}
            onSaved={refresh}
            onReview={setFiling}
          >
            <div className="mb-2.5 flex gap-1.5">
              {(['report', 'prescription'] as DocumentKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={cn('flex-1 rounded-xl px-2 py-1.5 text-[11px] font-bold ring-1 transition',
                    kind === k
                      ? 'bg-peach-500/15 text-peach-700 ring-peach-500/25'
                      : 'bg-white/70 text-ink-muted ring-transparent hover:text-ink')}
                >
                  {k === 'report' ? 'Report' : 'Prescription'}
                </button>
              ))}
            </div>
          </AddFiles>
        </div>
      )}

      <DocumentViewer doc={open} siblings={shown} onClose={() => setOpen(null)} onSelect={setOpen} />
    </div>
  );
}

/** The small marker the record panel puts on its Files tab. */
export function FilesTabIcon() {
  return <Upload className="h-3.5 w-3.5" />;
}
