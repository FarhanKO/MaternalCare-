import { useEffect, useRef, useState } from 'react';
import { Share } from '@capacitor/share';
import { Check, Clock, Copy, Key, QrCode as QrIcon, Send, Smartphone, Trash2, Unlink } from 'lucide-react';
import { QrCode } from '@/components/ui/QrCode';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { Guardian } from '@/data/sos';
import { savedName, useT } from '@/i18n';

/** "48271936" → "4827 1936", the way it is read out over a phone. */
const spoken = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;

interface Props {
  guardian: Guardian;
  /** where the guardian's phone can reach the server */
  origin: string;
  onList: (all: Guardian[]) => void;
  onRemove: () => void;
}

/**
 * One guardian: a code to pair their phone, or, once it is paired, the button
 * that takes the access away again.
 */
export function GuardianCard({ guardian: g, origin, onList, onRemove }: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const list = useRef(onList);
  list.current = onList;

  // while the code is on her screen, notice the moment their phone uses it
  const waiting = open && !g.appLinked;
  useEffect(() => {
    if (!waiting) return undefined;
    let stop = false;
    setError('');
    setCode(null);
    api.guardianCode(g.id).then((r) => { if (!stop) setCode(r.code); }).catch((e: Error) => { if (!stop) setError(savedName(t, e.message)); });
    const id = window.setInterval(() => {
      api.getGuardians().then((all) => {
        if (stop || !all.find((x) => x.id === g.id)?.appLinked) return;
        setOpen(false);
        list.current(all);
      }).catch(() => { /* the next look will do */ });
    }, 4000);
    return () => { stop = true; window.clearInterval(id); };
  }, [waiting, g.id]);

  const revoke = async () => {
    setBusy(true);
    setError('');
    try {
      await api.revokeGuardian(g.id);
      setOpen(false);
      onList(await api.getGuardians());
    } catch (e) { setError(savedName(t, (e as Error).message)); } finally { setBusy(false); }
  };

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(spoken(code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch { setError(t('guardian.couldNotCopyRead')); }
  };

  const send = async () => {
    if (!code) return;
    const text = t('guardian.myMaternalcareGuardianCode', { code: spoken(code) });
    try {
      if ((await Share.canShare()).value) { await Share.share({ text }); return; }
    } catch { return; /* she closed the share sheet */ }
    const digits = (g.phone ?? '').replace(/\D/g, '').replace(/^0(?=1\d{9}$)/, '880');
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="rounded-2xl border border-white/60 bg-white/70 p-3">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-rose-500/10 text-[11px] font-extrabold text-rose-600">
          {g.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-bold text-ink">{g.name}</span>
            <span className={cn('inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide',
              g.appLinked ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-500/15 text-amber-700')}>
              {g.appLinked ? <Check className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
              {g.appLinked ? t('guardian.paired') : t('guardian.notPaired')}
            </span>
          </div>
          <div className="text-[11px] font-semibold text-ink-muted">
            {[g.relation && savedName(t, g.relation), g.phone].filter(Boolean).join(' · ') || t('guardian.noNumberSaved')}
          </div>
        </div>
        <button onClick={onRemove} aria-label={t('guardian.remove', { name: g.name })}
          className="grid h-8 w-8 flex-none place-items-center rounded-lg text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {!(open && g.appLinked) && (
        <button onClick={() => { setError(''); setOpen(!open); }} aria-expanded={open}
          className={cn('mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-[12px] font-bold transition',
            g.appLinked ? 'border border-rose-300/70 bg-white/70 text-rose-700 hover:bg-white'
              : open ? 'bg-ink/[0.06] text-ink-soft hover:bg-ink/10' : 'bg-rose-500/10 text-rose-700 hover:bg-rose-500/15')}>
          {g.appLinked ? <Unlink className="h-3.5 w-3.5" /> : <Key className="h-3.5 w-3.5" />}
          {g.appLinked ? t('guardian.revokeAccess') : open ? t('guardian.hideCode') : t('guardian.pairingCode')}
        </button>
      )}

      {open && g.appLinked && (
        <div className="mt-2.5 rounded-3xl border border-rose-200/70 bg-rose-500/[0.06] p-3.5">
          <p className="text-[12px] font-semibold leading-relaxed text-ink-soft">
            {t('guardian.willNoLongerSee', { name: g.name })}
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <button onClick={() => setOpen(false)} disabled={busy}
              className="rounded-2xl border border-white/60 bg-white/80 py-2.5 text-[12px] font-bold text-ink-soft transition hover:bg-white">
              {t('guardian.keep')}
            </button>
            <button onClick={() => void revoke()} disabled={busy}
              className="rounded-2xl bg-rose-600 py-2.5 text-[12px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-60">
              {t('guardian.revokeAccess')}
            </button>
          </div>
        </div>
      )}

      {waiting && code && (
        <div className="mt-2.5 space-y-2.5">
          <div className="rounded-3xl border border-white/60 bg-white/80 p-4 text-center">
            <QrCode value={`${origin}/guardian-app/?c=${code}&api=${encodeURIComponent(`${origin}/api`)}`}
              label={t('guardian.qrCodeToPair', { name: g.name })} className="mx-auto h-44 w-44 rounded-xl" />
            <div className="mt-2 text-[28px] font-extrabold tabular-nums tracking-[0.08em] text-ink">{spoken(code)}</div>
            <div className="text-[11px] font-semibold text-ink-faint">{t('guardian.worksFor24Hours')}</div>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              <button onClick={() => void copy()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-600 py-2.5 text-[12px] font-bold text-white transition hover:bg-rose-700">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? t('guardian.copied') : t('guardian.copyCode')}
              </button>
              <button onClick={() => void send()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-300/70 bg-white/70 py-2.5 text-[12px] font-bold text-rose-700 transition hover:bg-white">
                <Send className="h-3.5 w-3.5" />{' '}{t('guardian.sendCode')}
              </button>
            </div>
          </div>
          <div className="rounded-3xl border border-white/60 bg-white/50 p-3.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">{t('guardian.whatDoes', { name: g.name })}</div>
            <ol className="mt-2 space-y-1.5">
              <li className="flex items-start gap-2 text-[11px] font-semibold text-ink-soft">
                <Smartphone className="mt-[1px] h-3.5 w-3.5 flex-none text-rose-500" />
                <span>{t('guardian.openThe')}{' '}<span className="font-extrabold text-rose-600">{t('guardian.guardianApp')}</span></span>
              </li>
              <li className="flex items-start gap-2 text-[11px] font-semibold text-ink-soft">
                <QrIcon className="mt-[1px] h-3.5 w-3.5 flex-none text-rose-500" />
                <span>{t('guardian.pasteTheCodeIn')}</span>
              </li>
            </ol>
          </div>
        </div>
      )}
      {waiting && !code && !error && <p className="mt-2.5 text-center text-[11px] font-semibold text-ink-muted">{t('guardian.makingACode')}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] font-bold text-rose-700">{error}</p>}
    </div>
  );
}
