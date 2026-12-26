import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquareText, NotebookPen, Send, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { PictureAdder } from './PictureAdder';
import { NewMark } from './NewMark';
import { PictureStrip } from './PictureStrip';
import type { CallShare } from './useCallShare';

export type PanelTab = 'notes' | 'talk';

/**
 * Beside the picture: "Notes" with their own on top and the other person's
 * under it, and "Conversation" for messages to each other.
 */
export function CallSidePanel({
  tab, onTab, onClose, share, role, unread, notesNew, boardNew, compact, live, onBoard, pauseCamera,
}: {
  tab: PanelTab; onTab: (t: PanelTab) => void; onClose: () => void;
  share: CallShare; role: 'doctor' | 'mother'; compact: boolean;
  /** new from the other person, and not looked at */
  unread: number; notesNew: boolean; boardNew: boolean;
  /** answered: pictures and the whiteboard need someone on the other side */
  live: boolean;
  onBoard: () => void;
  pauseCamera?: () => Promise<() => Promise<void>>;
}) {
  const { t } = useT();
  const tabs: { id: PanelTab; label: string; icon: typeof NotebookPen }[] = [
    { id: 'notes', label: t('call.tab.notes'), icon: NotebookPen },
    { id: 'talk', label: t('call.tab.talk'), icon: MessageSquareText },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col" data-no-drag>
      <div className={cn('flex flex-none items-center gap-2', compact ? 'px-2 py-2' : 'px-4 pb-3 pt-4')}>
        <div role="tablist" className="flex min-w-0 flex-1 gap-1 rounded-2xl bg-black/20 p-1">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id} type="button" role="tab" id={`call-tab-${id}`} aria-selected={tab === id} aria-controls={`call-panel-${id}`}
              onClick={() => onTab(id)}
              className={cn('relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[13px] font-bold transition-colors',
                tab === id ? 'bg-white text-emerald-800' : 'text-white/85 hover:bg-white/10')}
            >
              <Icon className="h-4 w-4 flex-none" /> <span className="truncate">{label}</span>
              {id === 'talk' && unread > 0 && <NewMark count={unread} className="relative ml-0.5 flex-none" />}
              {id === 'notes' && notesNew && <NewMark className="relative ml-0.5 flex-none" />}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label={t('call.panel.hide')} title={t('call.panel.hide')}
          className="grid h-9 w-9 flex-none place-items-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      {tab === 'notes'
        ? <Notes share={share} role={role} compact={compact} live={live} onBoard={onBoard} boardNew={boardNew} pauseCamera={pauseCamera} />
        : <Conversation share={share} role={role} compact={compact} />}
    </div>
  );
}

function Notes({ share, role, compact, live, onBoard, boardNew, pauseCamera }: {
  share: CallShare; role: 'doctor' | 'mother'; compact: boolean; live: boolean;
  onBoard: () => void; boardNew: boolean; pauseCamera?: () => Promise<() => Promise<void>>;
}) {
  const { t } = useT();
  const { mine, setMine, saveState, theirs, flush, pictures } = share;
  const status = saveState === 'saving' ? t('call.notes.saving') : saveState === 'saved' ? t('call.notes.saved')
    : saveState === 'error' ? t('call.notes.error') : '';
  const pad = compact ? 'px-2 pb-2' : 'px-4 pb-4';
  return (
    <div id="call-panel-notes" role="tabpanel" aria-labelledby="call-tab-notes" className={cn('flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto', pad)}>
      <label className="flex min-h-[118px] flex-1 flex-col">
        <span className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px] font-bold">
          {t('call.notes.title')}
          <span className={cn('text-[11px] font-semibold', saveState === 'error' ? 'text-amber-200' : 'text-white/75')} aria-live="polite">{status}</span>
        </span>
        <textarea
          value={mine}
          onChange={(e) => setMine(e.target.value)}
          onBlur={() => { void flush(); }}
          disabled={saveState === 'loading'}
          maxLength={20000}
          placeholder={role === 'doctor' ? t('call.notes.placeholderDoctor') : t('call.notes.placeholderMother')}
          className="min-h-0 w-full flex-1 resize-none rounded-2xl bg-white/[0.1] p-3 text-[16px] leading-relaxed text-white ring-1 ring-white/20 placeholder:text-white/65 focus:outline-none focus:ring-2 focus:ring-white/60 sm:text-[14px]"
        />
      </label>
      <PictureStrip dark pictures={pictures.filter((p) => p.sender === role)} onRemove={share.removePicture} />
      {live && theirs !== null && <PictureAdder dark compact={compact} onAdd={share.addPicture} onBoard={onBoard} boardNew={boardNew} pauseCamera={pauseCamera} />}
      {theirs !== null && (
        <div className="flex min-h-[118px] flex-1 flex-col">
          <span className="mb-1.5 text-[12.5px] font-bold">{t(role === 'doctor' ? 'call.notes.theirs.mother' : 'call.notes.theirs.doctor')}</span>
          <Following text={theirs} empty={t(role === 'doctor' ? 'call.notes.theirs.emptyMother' : 'call.notes.theirs.emptyDoctor')} />
          <div className="mt-2 empty:hidden"><PictureStrip dark pictures={pictures.filter((p) => p.sender !== role)} /></div>
        </div>
      )}
    </div>
  );
}

/** The other person's notes: read only, and scrolled along as they write. */
function Following({ text, empty }: { text: string; empty: string }) {
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [text]);
  return (
    <div
      ref={box} tabIndex={0}
      onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}
      className={cn('min-h-[88px] flex-1 basis-0 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-black/20 p-3 text-[14px] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
        text ? 'text-white' : 'text-white/70')}
    >
      {text || empty}
    </div>
  );
}

function Conversation({ share, role, compact }: { share: CallShare; role: 'doctor' | 'mother'; compact: boolean }) {
  const { t, locale } = useT();
  const { messages, say } = share;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError(null);
    try { await say(body); setText(''); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    setBusy(false);
  };

  return (
    <div id="call-panel-talk" role="tabpanel" aria-labelledby="call-tab-talk" className={cn('flex min-h-0 flex-1 flex-col', compact ? 'px-2 pb-2' : 'px-4 pb-4')}>
      <div ref={list} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-3">
        {!messages.length && <p className="px-2 pt-6 text-center text-[13px] leading-relaxed text-white/75">{t('call.talk.empty')}</p>}
        {messages.map((m) => {
          const own = m.sender === role;
          return (
            <div key={m.id} className={cn('flex', own ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-[14px] leading-snug', own ? 'rounded-br-md bg-white text-ink' : 'rounded-bl-md bg-black/25 text-white')}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <time dateTime={m.sentAt} className={cn('mt-0.5 block text-right text-[10.5px]', own ? 'text-ink-muted' : 'text-white/70')}>
                  {new Date(m.sentAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}
                </time>
              </div>
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="mb-2 rounded-xl bg-amber-200 px-3 py-2 text-[12.5px] font-semibold text-amber-950">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex flex-none items-end gap-2">
        <textarea
          value={text} rows={1} maxLength={2000} aria-label={t('call.talk.placeholder')} placeholder={t('call.talk.placeholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
          className="max-h-28 min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl bg-white/[0.1] px-3.5 py-2.5 text-[16px] text-white ring-1 ring-white/20 [field-sizing:content] placeholder:text-white/65 focus:outline-none focus:ring-2 focus:ring-white/60 sm:text-[14px]"
        />
        <button type="submit" disabled={!text.trim() || busy} aria-label={t('call.talk.send')}
          className="grid h-11 w-11 flex-none place-items-center rounded-full bg-white text-brand-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
        </button>
      </form>
    </div>
  );
}
