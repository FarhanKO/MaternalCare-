import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Camera, FileHeart, ImagePlus, Loader2, NotebookPen, PenTool, Pill, SwitchCamera, X } from 'lucide-react';
import type { CallPicture } from '@/lib/api';
import { NewMark } from './NewMark';
import { cn } from '@/lib/cn';
import { onBack } from '@/lib/backStack';
import { IMAGE_ACCEPT, prepareDocument, type ReadyFile } from '@/lib/imagePrep';
import { useT } from '@/i18n';

export type PictureKind = CallPicture['kind'];
export interface NewPicture { image: string; kind: PictureKind; takenOn: string; board?: boolean }

const pad = (n: number) => String(n).padStart(2, '0');
/** Today where the person is, not where the server is. */
export const todayHere = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Where a picture goes: on her record as a prescription or a report, or only with these notes. */
export function KindChoice({ value, onChange }: { value: PictureKind; onChange: (k: PictureKind) => void }) {
  const { t } = useT();
  const kinds: { id: PictureKind; icon: typeof Pill }[] = [
    { id: 'prescription', icon: Pill }, { id: 'report', icon: FileHeart }, { id: 'note', icon: NotebookPen },
  ];
  return (
    <div role="radiogroup" aria-label={t('call.pic.where')} className="grid grid-cols-3 gap-2">
      {kinds.map(({ id, icon: Icon }) => (
        <button
          key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
          className={cn('flex flex-col items-center gap-1 rounded-2xl px-1.5 py-2.5 text-[12.5px] font-bold ring-1 transition-colors',
            value === id ? 'bg-emerald-700 text-white ring-emerald-700' : 'bg-white text-ink-soft ring-ink/15 hover:text-ink')}
        >
          <Icon className="h-4 w-4" /> {t(`call.pic.kind.${id}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * Camera, gallery and, during a call, the whiteboard: the row under the notes.
 *
 * The camera opens inside the page rather than in the phone's camera app,
 * which would take the camera away from the call and may close the page. The
 * call's own picture is paused meanwhile (`pauseCamera`), since most phones
 * run one camera at a time.
 */
export function PictureAdder({ onAdd, onBoard, boardNew, pauseCamera, dark, compact }: {
  onAdd: (p: NewPicture) => Promise<unknown>;
  onBoard?: () => void;
  /** the other person drew something not looked at yet */
  boardNew?: boolean;
  /** switches the call's camera off, and answers with how to switch it back on */
  pauseCamera?: () => Promise<() => Promise<void>>;
  dark?: boolean;
  compact?: boolean;
}) {
  const { t } = useT();
  const [step, setStep] = useState<'camera' | 'reading' | 'check' | null>(null);
  const [ready, setReady] = useState<ReadyFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const app = useRef<HTMLInputElement>(null);

  const take = useCallback(async (file: File) => {
    setStep('reading'); setError(null);
    try {
      setReady(await prepareDocument(file));
      setStep('check');
    } catch (err) {
      setStep(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void take(file);
  };
  const close = useCallback(() => { setStep(null); setReady(null); }, []);

  const button = cn('flex min-w-0 flex-auto items-center justify-center gap-1.5 rounded-2xl px-1.5 font-bold transition-colors',
    compact ? 'h-9 text-[11.5px]' : 'h-11 text-[12.5px] sm:text-[13px]',
    dark ? 'bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25' : 'bg-white/80 text-ink-soft ring-1 ring-ink/10 hover:bg-white hover:text-ink');
  return (
    <>
      <div className="flex flex-none gap-2" role="group" aria-label={t('call.pic.add')}>
        <button type="button" className={button} onClick={() => { setError(null); setStep('camera'); }}>
          <Camera className="h-4 w-4 flex-none" /> <span className="truncate">{t('call.pic.camera')}</span>
        </button>
        <button type="button" className={button} onClick={() => { setError(null); gallery.current?.click(); }}>
          <ImagePlus className="h-4 w-4 flex-none" /> <span className="truncate">{t('call.pic.gallery')}</span>
        </button>
        {onBoard && (
          <button type="button" className={cn(button, 'relative')} onClick={onBoard}>
            <PenTool className="h-4 w-4 flex-none" /> <span className="truncate">{t('call.board')}</span>
            {boardNew && <NewMark className="absolute -right-1 -top-1" />}
          </button>
        )}
        <input ref={gallery} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={picked} tabIndex={-1} aria-hidden />
        <input ref={app} type="file" accept="image/*" capture="environment" className="hidden" onChange={picked} tabIndex={-1} aria-hidden />
      </div>
      {error && <p role="alert" className={cn('rounded-xl px-3 py-2 text-[12.5px] font-semibold', dark ? 'bg-amber-200 text-amber-950' : 'bg-rose-500/10 text-rose-700')}>{error}</p>}
      {step === 'camera' && (
        <CameraShot pauseCamera={pauseCamera} onShot={(f) => { void take(f); }} onClose={close}
          onUseApp={() => { setStep(null); app.current?.click(); }} />
      )}
      {(step === 'reading' || step === 'check') && (
        <CheckPicture file={ready} onClose={close} onSave={async (p) => { await onAdd(p); close(); }} />
      )}
    </>
  );
}

/** Over everything, the call included. Escape and the phone's back button close it. */
function Overlay({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); latest.current(); } };
    window.addEventListener('keydown', onKey, true);
    const off = onBack(() => latest.current());
    return () => { window.removeEventListener('keydown', onKey, true); off(); };
  }, []);
  return createPortal(
    // a drag or tap in here is not one on the small call window it was opened from
    <div role="dialog" aria-modal="true" aria-label={label} data-picture-dialog className="fixed inset-0 z-[148]" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {children}
    </div>,
    document.body,
  );
}

function CameraShot({ pauseCamera, onShot, onClose, onUseApp }: {
  pauseCamera?: () => Promise<() => Promise<void>>;
  onShot: (f: File) => void; onClose: () => void; onUseApp: () => void;
}) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [several, setSeveral] = useState(false);
  const pause = useRef(pauseCamera);

  /* the call's camera is off for as long as this is open */
  const paused = useRef<Promise<() => Promise<void>> | null>(null);
  useEffect(() => {
    const p = pause.current?.() ?? null;
    paused.current = p;
    return () => { void p?.then((resume) => resume()).catch(() => { /* the camera button is still there */ }); };
  }, []);

  useEffect(() => {
    let mine = true;
    let stream: MediaStream | null = null;
    setLive(false); setFailed(false);
    (async () => {
      try {
        await paused.current?.catch(() => {});
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        });
        if (!mine) return;
        const el = video.current;
        if (el) { el.srcObject = stream; await el.play().catch(() => {}); }
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (mine) { setSeveral(all.filter((d) => d.kind === 'videoinput').length > 1); setLive(true); }
      } catch { if (mine) setFailed(true); } finally { if (!mine) stream?.getTracks().forEach((track) => track.stop()); }
    })();
    return () => { mine = false; stream?.getTracks().forEach((track) => track.stop()); };
  }, [facing]);

  const shoot = () => {
    const el = video.current;
    if (!el?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = el.videoWidth; canvas.height = el.videoHeight;
    canvas.getContext('2d')?.drawImage(el, 0, 0);
    // toDataURL, not toBlob, which Chrome puts off while anything moves (see imagePrep)
    const bytes = atob(canvas.toDataURL('image/jpeg', 0.95).split(',')[1]);
    onShot(new File([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], `photo-${todayHere()}.jpg`, { type: 'image/jpeg' }));
  };

  return (
    <Overlay label={t('call.pic.camera')} onClose={onClose}>
      <div className="flex h-full flex-col bg-black text-white">
        <div className="relative min-h-0 flex-1">
          <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-contain" />
          {!live && (
            <div className="absolute inset-0 grid place-items-center px-6 text-center">
              {failed ? (
                <div className="max-w-xs">
                  <p className="text-[15px] font-semibold">{t('call.pic.cameraFailed')}</p>
                  <button type="button" onClick={onUseApp} className="mt-4 rounded-full bg-white px-5 py-2.5 text-[14px] font-bold text-ink">{t('call.pic.useApp')}</button>
                </div>
              ) : <Loader2 className="h-7 w-7 animate-spin" />}
            </div>
          )}
          {pauseCamera && live && (
            <p className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] mx-auto w-fit max-w-full rounded-full bg-black/60 px-3.5 py-1.5 text-center text-[12.5px] font-semibold">{t('call.pic.paused')}</p>
          )}
        </div>
        <div className="grid flex-none grid-cols-3 items-center px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">
          <button type="button" onClick={onClose} aria-label={t('call.pic.cancel')} className="grid h-12 w-12 place-items-center rounded-full bg-white/15 hover:bg-white/25"><X className="h-5 w-5" /></button>
          <button type="button" onClick={shoot} disabled={!live} aria-label={t('call.pic.shoot')}
            className="grid h-[72px] w-[72px] place-items-center justify-self-center rounded-full bg-white ring-4 ring-white/35 ring-offset-2 ring-offset-black transition-transform active:scale-95 disabled:opacity-40">
            <Camera className="h-7 w-7 text-ink" />
          </button>
          {several && (
            <button type="button" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} aria-label={t('call.ctl.flip')}
              className="grid h-12 w-12 place-items-center justify-self-end rounded-full bg-white/15 hover:bg-white/25"><SwitchCamera className="h-5 w-5" /></button>
          )}
        </div>
      </div>
    </Overlay>
  );
}

/** Large enough to see that it can be read, and where it should go. */
function CheckPicture({ file, onSave, onClose }: {
  file: ReadyFile | null; onSave: (p: NewPicture) => Promise<void>; onClose: () => void;
}) {
  const { t } = useT();
  const [whole, setWhole] = useState(false);
  const [kind, setKind] = useState<PictureKind>('prescription');
  const [date, setDate] = useState(todayHere);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = whole && file?.whole ? file.whole : file;

  const save = async () => {
    if (!shown || busy) return;
    setBusy(true); setError(null);
    try { await onSave({ image: shown.dataUrl, kind, takenOn: date || todayHere() }); } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Overlay label={t('call.pic.add')} onClose={() => { if (!busy) onClose(); }}>
      <div className="flex h-full items-end justify-center bg-ink/60 sm:items-center sm:p-4">
        <div className="flex max-h-[90%] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-[#f4f7f6] text-ink shadow-float sm:rounded-[28px]">
          <div className="flex flex-none items-center justify-between px-5 pb-3 pt-4">
            <h2 className="text-[16px] font-extrabold">{t('call.pic.check')}</h2>
            <button type="button" onClick={onClose} disabled={busy} aria-label={t('call.pic.cancel')} className="grid h-9 w-9 place-items-center rounded-xl text-ink-soft hover:bg-ink/10"><X className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 pb-4">
            {shown ? <img src={shown.dataUrl} alt={t('call.pic.preview')} className="mx-auto max-h-[42vh] w-full rounded-2xl bg-ink/[0.06] object-contain" />
              : <div className="grid h-48 place-items-center rounded-2xl bg-ink/[0.06]"><Loader2 className="h-6 w-6 animate-spin text-ink-muted" /></div>}
            {file?.whole && (
              <div role="group" aria-label={t('call.pic.crop')} className="flex rounded-2xl bg-ink/[0.07] p-1">
                {[false, true].map((w) => (
                  <button key={String(w)} type="button" aria-pressed={whole === w} onClick={() => setWhole(w)}
                    className={cn('flex-1 rounded-xl px-2 py-1.5 text-[12.5px] font-bold', whole === w ? 'bg-white text-ink shadow-soft' : 'text-ink-muted hover:text-ink')}>
                    {t(w ? 'call.pic.whole' : 'call.pic.cropped')}
                  </button>
                ))}
              </div>
            )}
            <div>
              <h3 className="mb-1.5 text-[13px] font-bold">{t('call.pic.where')}</h3>
              <KindChoice value={kind} onChange={setKind} />
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">{t(kind === 'note' ? 'call.pic.toNotes' : 'call.pic.toRecord')}</p>
            </div>
            {kind !== 'note' && (
              <label className="flex items-center justify-between gap-3 text-[13px] font-bold">
                {t('call.pic.date')}
                <input type="date" value={date} max={todayHere()} onChange={(e) => setDate(e.target.value)}
                  className="h-10 rounded-xl border border-ink/15 bg-white px-3 text-[16px] font-semibold sm:text-[14px]" />
              </label>
            )}
            {error && <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-[12.5px] font-semibold text-rose-700">{error}</p>}
          </div>
          <div className="flex-none border-t border-ink/10 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5">
            <button type="button" onClick={() => { void save(); }} disabled={!shown || busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 text-[15px] font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {t('call.pic.save')}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
