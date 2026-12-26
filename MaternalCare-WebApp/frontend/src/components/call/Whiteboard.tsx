import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Eraser, Loader2, Pencil, Save, Trash2, Type, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { COLORS, HEAD_H, PAGE_H, PAGE_W, TEXT_SIZE, paint, type Board, type Side } from './board';
import { KindChoice, type PictureKind } from './PictureAdder';

type Tool = 'pen' | 'text' | 'rub';

/**
 * The sheet both people draw on, in place of the other person's picture.
 * Where there is little room (the small call window, or a phone with the notes
 * open) it is only looked at.
 */
export function Whiteboard({ board, side, head, mini, bare, still, unsaved, onSave, onClear, onClose }: {
  board: Board; side: Side; head: { left: string; right: string }; mini: boolean;
  /** in the window over other apps: the sheet and nothing round it */
  bare: boolean; still: boolean; unsaved: boolean;
  onSave: (kind: PictureKind) => Promise<void>; onClear: () => void; onClose: () => void;
}) {
  const { t } = useT();
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const [saving, setSaving] = useState<'choose' | 'busy' | 'done' | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* as large as fits, always the same shape on both sides */
  useEffect(() => {
    const el = area.current;
    if (!el) return undefined;
    const fit = () => {
      const w = Math.floor(Math.min(el.clientWidth, (el.clientHeight * PAGE_W) / PAGE_H));
      setSize({ w, h: Math.floor((w * PAGE_H) / PAGE_W) });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /* every point, at most once a frame, without going through React */
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !size.w) return undefined;
    const px = Math.round(size.w * Math.min(window.devicePixelRatio || 1, 2.5));
    el.width = px;
    el.height = Math.round((px * PAGE_H) / PAGE_W);
    let frame = 0;
    const draw = () => { frame = 0; paint(ctx, px, board, head); };
    const ask = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    const off = board.subscribe(ask);
    // names in Bangla are drawn before their letters have loaded
    void document.fonts?.ready.then(ask);
    return () => { off(); cancelAnimationFrame(frame); };
  }, [board, size, head]);

  const at = (e: PointerEvent, clientX = e.clientX, clientY = e.clientY) => {
    const r = canvas.current!.getBoundingClientRect();
    return {
      x: Math.round(Math.min(PAGE_W, Math.max(0, ((clientX - r.left) / r.width) * PAGE_W))),
      y: Math.round(Math.min(PAGE_H, Math.max(HEAD_H, ((clientY - r.top) / r.height) * PAGE_H))),
    };
  };
  const pen = useRef<number | null>(null);
  const rubbed = useRef(false);
  const rub = (x: number, y: number) => {
    const ids = board.at(x, y, 20).filter((m) => board.mayRemove(m.id)).map((m) => m.id);
    if (ids.length) { board.remove(ids, rubbed.current); rubbed.current = true; }
  };

  const commit = () => {
    if (typing) board.write(color, typing.x, typing.y, typing.text);
    setTyping(null);
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (still || pen.current !== null || e.button !== 0) return;
    const { x, y } = at(e);
    if (tool === 'text') {
      e.preventDefault();          // or the new box would lose the focus to the sheet
      if (typing) { commit(); return; }
      const mine = board.at(x, y, 4).find((m) => m.text !== undefined && board.mayRemove(m.id));
      if (mine) { setColor(mine.c); setTyping({ x: mine.x!, y: mine.y!, text: mine.text! }); board.remove([mine.id]); } else setTyping({ x: Math.min(x, PAGE_W - 140), y: Math.max(HEAD_H + 6, y - TEXT_SIZE / 2), text: '' });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pen.current = e.pointerId;
    if (tool === 'pen') board.start(color, x, y); else { rubbed.current = false; rub(x, y); }
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pen.current !== e.pointerId) return;
    // the points between two frames too, or a quick signature turns into corners
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e.nativeEvent]) {
      const { x, y } = at(e, p.clientX, p.clientY);
      if (tool === 'pen') board.move(x, y); else rub(x, y);
    }
  };
  const up = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pen.current !== e.pointerId) return;
    pen.current = null;
    if (tool === 'pen') board.end();
  };

  const save = async (kind: PictureKind) => {
    setSaving('busy'); setError(null);
    try {
      await onSave(kind);
      setSaving('done');
      window.setTimeout(() => setSaving((s) => (s === 'done' ? null : s)), 1600);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setSaving(null); }
  };
  const pressSave = () => {
    if (typing) commit();
    // the sheet is headed with the doctor's name: only they file it as a prescription
    if (side === 'mother') void save('note'); else setSaving(saving === 'choose' ? null : 'choose');
  };

  const k = size.w / PAGE_W;
  const btn = 'grid h-9 w-9 flex-none place-items-center rounded-xl transition-colors disabled:opacity-35';
  const tools: { id: Tool; icon: typeof Pencil }[] = [{ id: 'pen', icon: Pencil }, { id: 'text', icon: Type }, { id: 'rub', icon: Eraser }];

  return (
    <div className={cn('absolute inset-0 z-[12] flex flex-col bg-[#043d2c]', still ? cn('pointer-events-none', bare ? 'p-1' : mini ? 'px-1 pb-14 pt-[52px]' : 'pb-24 pt-[calc(max(1rem,env(safe-area-inset-top))+5.75rem)]') : 'px-2 pb-[max(7rem,calc(env(safe-area-inset-bottom)+6rem))] pt-[calc(max(1rem,env(safe-area-inset-top))+5.75rem)] sm:px-4 sm:pb-36')} data-no-drag={still ? undefined : true}>
      {!still && (
        <div role="toolbar" aria-label={t('call.board')} className="relative z-10 mx-auto mb-2 flex w-full max-w-xl flex-none flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-2xl bg-white px-2 py-1.5 text-ink shadow-soft">
          <span className="flex gap-0.5">
            {tools.map(({ id, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={tool === id} aria-label={t(`call.board.${id}`)} title={t(`call.board.${id}`)}
                onPointerDown={(e) => e.preventDefault()} onClick={() => { if (typing) commit(); setTool(id); }}
                className={cn(btn, tool === id ? 'bg-emerald-700 text-white' : 'hover:bg-ink/[0.07]')}><Icon className="h-[18px] w-[18px]" /></button>
            ))}
          </span>
          <span className="flex" role="radiogroup" aria-label={t('call.board.color')}>
            {COLORS.map((c, i) => (
              <button key={c} type="button" role="radio" aria-checked={color === i} aria-label={t(`call.board.color.${i as 0 | 1 | 2}`)}
                onPointerDown={(e) => e.preventDefault()} onClick={() => { setColor(i); if (tool === 'rub') setTool('pen'); }}
                className="grid h-9 w-8 place-items-center">
                <span style={{ background: c }} className={cn('h-5 w-5 rounded-full ring-offset-2 ring-offset-white', color === i && tool !== 'rub' && 'ring-2 ring-ink/60')} />
              </button>
            ))}
          </span>
          <span className="flex gap-0.5">
            <button type="button" onClick={() => board.undo()} disabled={!board.canUndo} aria-label={t('call.board.undo')} title={t('call.board.undo')} className={cn(btn, 'hover:bg-ink/[0.07]')}><Undo2 className="h-[18px] w-[18px]" /></button>
            <button type="button" onClick={() => { setTyping(null); onClear(); }} disabled={board.empty} aria-label={t('call.board.clear')} title={t('call.board.clear')} className={cn(btn, 'hover:bg-ink/[0.07]')}><Trash2 className="h-[18px] w-[18px]" /></button>
          </span>
          <span className="flex items-center gap-1.5">
            <button type="button" onClick={pressSave} disabled={saving === 'busy' || (!unsaved && saving !== 'choose' && !typing)} aria-expanded={side === 'doctor' ? saving === 'choose' : undefined}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-[13px] font-bold text-white transition-colors hover:bg-emerald-800 disabled:bg-emerald-700/45">
              {saving === 'busy' ? <Loader2 className="h-4 w-4 animate-spin" /> : !unsaved && !board.empty ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {t(!unsaved && !board.empty && saving !== 'busy' ? 'call.notes.saved' : 'call.pic.save')}
            </button>
            <button type="button" onClick={() => { if (typing) commit(); onClose(); }} className="flex h-9 items-center gap-1 rounded-xl px-2.5 text-[13px] font-bold text-ink-soft hover:bg-ink/[0.07]">
              <X className="h-4 w-4" /> {t('call.board.close')}
            </button>
          </span>
          {saving === 'choose' && (
            <div className="absolute inset-x-0 top-full z-20 mt-2 rounded-2xl bg-white p-3 shadow-float ring-1 ring-ink/10">
              <p className="mb-2 text-[13px] font-bold">{t('call.pic.where')}</p>
              <KindChoice value={'' as PictureKind} onChange={(kind) => { void save(kind); }} />
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="mx-auto mb-2 flex-none rounded-xl bg-amber-200 px-3 py-2 text-[12.5px] font-semibold text-amber-950">{error}</p>}
      <div ref={area} className="relative min-h-0 flex-1">
        <div className="absolute left-1/2 top-0 -translate-x-1/2 overflow-hidden rounded-xl shadow-2xl" style={{ width: size.w, height: size.h }}>
          <canvas
            ref={canvas} role="img" aria-label={t('call.board.sheet')}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            className={cn('block h-full w-full touch-none select-none', tool === 'text' ? 'cursor-text' : tool === 'rub' ? 'cursor-cell' : 'cursor-crosshair')}
          />
          {typing && !still && (
            <textarea
              autoFocus value={typing.text} aria-label={t('call.board.text')} placeholder={t('call.board.type')} maxLength={600}
              onChange={(e) => setTyping({ ...typing, text: e.target.value })}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Escape') { e.stopPropagation(); commit(); }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); commit(); }
              }}
              style={{ left: typing.x * k - 5, top: typing.y * k - 5, width: Math.max(130, size.w - typing.x * k - 6), fontSize: Math.max(16, TEXT_SIZE * k), color: COLORS[color] }}
              rows={Math.max(1, typing.text.split('\n').length)}
              className="absolute resize-none rounded-lg bg-white/95 p-1 font-semibold leading-[1.3] outline-none ring-2 ring-emerald-600 [field-sizing:content] placeholder:text-ink-muted"
            />
          )}
        </div>
        {board.empty && !typing && !still && size.h > 220 && (
          <p className="pointer-events-none absolute inset-x-6 top-[42%] text-center text-[14px] font-semibold text-ink-muted">{t('call.board.empty')}</p>
        )}
      </div>
    </div>
  );
}
