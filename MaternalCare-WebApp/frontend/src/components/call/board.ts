/**
 * The whiteboard two people share on a call.
 *
 * What travels is not a picture but the marks themselves: points of a line as
 * it is drawn, or a piece of text. Both browsers draw the same marks on the
 * same sheet (1000 units wide, 1250 high), so it is sharp at any size and a
 * line appears on the other side while the pen is still moving.
 *
 * Every mark has an id that names who made it. A removed id is remembered, so
 * two copies can be joined after a dropped connection without a mark coming
 * back from the dead.
 */
import { leanQuality } from '@/lib/shrink';

export const PAGE_W = 1000;
export const PAGE_H = 1250;
/** the strip at the top with who and when, which nobody draws */
export const HEAD_H = 62;
export const COLORS = ['#13211c', '#1d4ed8', '#c81e3a'] as const;

export type Side = 'doctor' | 'mother';
export interface Mark {
  id: string;
  /** 0–2, into COLORS */
  c: number;
  /** a line: x, y, x, y… */
  p?: number[];
  /** or words, at x, y */
  text?: string;
  x?: number;
  y?: number;
}

export type BoardPacket =
  | { t: 'line'; id: string; c: number; from: number; p: number[] }
  | { t: 'mark'; m: Mark }
  | { t: 'del'; ids: string[] }
  | { t: 'open'; by: Side }
  | { t: 'close' }
  | { t: 'ask' }
  | { t: 'all'; marks: Mark[]; gone: string[]; open: Side | null };

const LINE_W = 5;
export const TEXT_SIZE = 34;
const TEXT_LINE = 44;
/** a longer line goes on as a new mark, so every mark fits in one packet */
const MAX_POINTS = 1600;
const MAX_MARKS = 3000;
const MAX_TEXT = 600;
/** characters of JSON in one packet; LiveKit's reliable packets hold about 15 KB */
const PACKET = 11_000;
const FONT = `600 ${TEXT_SIZE}px Manrope, "Noto Sans Bengali", "Nirmala UI", system-ui, sans-serif`;

const sideOf = (id: string): Side => (id[0] === 'd' ? 'doctor' : 'mother');
const unit = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));

/** What came from the other browser, made safe to draw; null if it is not a mark. */
function clean(m: Mark): Mark | null {
  if (!m || typeof m.id !== 'string' || !/^[dm][a-z0-9-]{1,40}$/.test(m.id)) return null;
  const c = unit(m.c, COLORS.length - 1);
  if (typeof m.text === 'string') return { id: m.id, c, text: m.text.slice(0, MAX_TEXT), x: unit(m.x, PAGE_W), y: unit(m.y, PAGE_H) };
  if (!Array.isArray(m.p)) return null;
  return { id: m.id, c, p: m.p.slice(0, MAX_POINTS * 2).map((v, i) => unit(v, i % 2 ? PAGE_H : PAGE_W)) };
}

let measure: CanvasRenderingContext2D | null = null;
/** The text in lines that fit between its start and the right edge. */
function wrapped(m: Mark): string[] {
  measure ??= document.createElement('canvas').getContext('2d');
  if (!measure) return (m.text ?? '').split('\n');
  measure.font = FONT;
  const room = Math.max(120, PAGE_W - (m.x ?? 0) - 24);
  return (m.text ?? '').split('\n').flatMap((line) => {
    const out: string[] = [];
    let now = '';
    for (const word of line.split(' ')) {
      const next = now ? `${now} ${word}` : word;
      if (now && measure!.measureText(next).width > room) { out.push(now); now = word; } else now = next;
    }
    return [...out, now];
  });
}

type Step = { add: string[] } | { del: Mark[] };

export class Board {
  marks = new Map<string, Mark>();
  gone = new Set<string>();
  /** who put the board up; null while it is down */
  openedBy: Side | null = null;
  /** goes up with every finished change: what was saved is compared with it */
  version = 0;
  /** goes up with every change the other person makes, for the "something new" mark */
  news = 0;
  private steps: Step[] = [];
  private n = 0;
  private base = Math.random().toString(36).slice(2, 8);
  private drawing: { id: string; c: number; sent: number; add: string[] } | null = null;
  private listeners = new Set<() => void>();
  private timer = 0;

  constructor(readonly side: Side, private send: (p: BoardPacket) => void) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private tell(done = true) { if (done) this.version += 1; this.listeners.forEach((fn) => fn()); }
  private newId() { this.n += 1; return `${this.side[0]}${this.base}-${this.n.toString(36)}`; }

  get empty() { return this.marks.size === 0; }
  get canUndo() { return this.steps.length > 0; }

  /* ------------------------------------------------------- drawing */
  start(c: number, x: number, y: number) {
    if (this.marks.size >= MAX_MARKS) return;
    const id = this.newId();
    this.marks.set(id, { id, c, p: [x, y] });
    this.drawing = { id, c, sent: 0, add: [...(this.drawing?.add ?? []), id] };
    this.later();
    this.tell(false);
  }

  move(x: number, y: number) {
    const d = this.drawing;
    const p = d && this.marks.get(d.id)?.p;
    if (!d || !p) return;
    const lx = p[p.length - 2]; const ly = p[p.length - 1];
    if (Math.hypot(x - lx, y - ly) < 2) return;
    p.push(x, y);
    if (p.length >= MAX_POINTS) { this.flush(); this.start(d.c, x, y); }
    this.later();
    this.tell(false);
  }

  end() {
    const d = this.drawing;
    if (!d) return;
    this.flush();
    this.drawing = null;
    this.steps.push({ add: d.add });
    this.tell();
  }

  /** the points since the last time, a few times a second */
  private later() { if (!this.timer) this.timer = window.setTimeout(() => this.flush(), 50); }
  private flush() {
    window.clearTimeout(this.timer); this.timer = 0;
    const d = this.drawing;
    const p = d && this.marks.get(d.id)?.p;
    if (!d || !p || p.length <= d.sent) return;
    this.send({ t: 'line', id: d.id, c: d.c, from: d.sent, p: p.slice(d.sent) });
    d.sent = p.length;
  }

  write(c: number, x: number, y: number, text: string) {
    const said = text.replace(/\s+$/, '').slice(0, MAX_TEXT);
    if (!said.trim() || this.marks.size >= MAX_MARKS) return;
    const m: Mark = { id: this.newId(), c, x: unit(x, PAGE_W), y: unit(y, PAGE_H), text: said };
    this.marks.set(m.id, m);
    this.steps.push({ add: [m.id] });
    this.send({ t: 'mark', m });
    this.tell();
  }

  /** the doctor may rub out anything; she may rub out what is hers */
  mayRemove(id: string) { return this.side === 'doctor' || sideOf(id) === this.side; }

  /** Take marks off the sheet. Rubbing out in one stroke is one step to undo. */
  remove(ids: string[], join = false) {
    const out = ids.filter((id) => this.marks.has(id) && this.mayRemove(id));
    if (!out.length) return;
    const taken = out.map((id) => this.marks.get(id)!);
    this.drop(out);
    const last = this.steps[this.steps.length - 1];
    if (join && last && 'del' in last) last.del.push(...taken); else this.steps.push({ del: taken });
    for (let i = 0; i < out.length; i += 400) this.send({ t: 'del', ids: out.slice(i, i + 400) });
    this.tell();
  }

  clear() { this.remove([...this.marks.keys()]); }

  undo() {
    const s = this.steps.pop();
    if (!s) return;
    if ('add' in s) {
      const ids = s.add.filter((id) => this.marks.has(id));
      this.drop(ids);
      if (ids.length) this.send({ t: 'del', ids });
    } else {
      // under new ids: the old ones are remembered as removed on both sides
      for (const m of s.del) {
        const back = { ...m, id: this.newId() };
        this.marks.set(back.id, back);
        this.send({ t: 'mark', m: back });
        this.steps = this.steps.map((st) => ('add' in st ? { add: st.add.map((id) => (id === m.id ? back.id : id)) } : st));
      }
    }
    this.tell();
  }

  private drop(ids: string[]) { ids.forEach((id) => { this.marks.delete(id); this.gone.add(id); }); }

  /* ------------------------------------------------- up and down */
  open() { if (!this.openedBy) { this.openedBy = this.side; this.send({ t: 'open', by: this.side }); this.tell(false); } }
  close() { if (this.openedBy) { this.openedBy = null; this.send({ t: 'close' }); this.tell(false); } }

  /** after joining or a dropped connection: ask for theirs, and give ours */
  sync() { this.send({ t: 'ask' }); this.sendAll(); }
  private sendAll() {
    const marks = [...this.marks.values()];
    const gone = [...this.gone].slice(-300);
    if (!marks.length && !gone.length && !this.openedBy) return;
    let part: Mark[] = []; let size = 0; let first = true;
    const push = () => { this.send({ t: 'all', marks: part, gone: first ? gone : [], open: this.openedBy }); part = []; size = 0; first = false; };
    for (const m of marks) {
      const s = JSON.stringify(m).length;
      if (part.length && size + s > PACKET - (first ? gone.length * 16 : 0)) push();
      part.push(m); size += s;
    }
    if (part.length || first) push();
  }

  /* --------------------------------------------- from the other side */
  receive(p: BoardPacket) {
    const theirs = this.side === 'doctor' ? 'mother' : 'doctor';
    if (p.t === 'ask') { this.sendAll(); return; }
    if (p.t === 'open') { if (!this.openedBy) this.news += 1; this.openedBy ??= theirs; this.tell(false); return; }
    if (p.t === 'close') { this.openedBy = null; this.tell(false); return; }
    if (p.t === 'line') {
      const m = clean({ id: p.id, c: p.c, p: p.p });
      if (!m?.p || this.gone.has(m.id) || sideOf(m.id) !== theirs) return;
      const have = this.marks.get(m.id);
      // the whole sheet may have come in between, with some of these points in it
      const known = (have?.p?.length ?? 0) - unit(p.from, MAX_POINTS * 2);
      if (known < 0) { this.askAgain(); return; }
      if (have?.p) { if (have.p.length < MAX_POINTS * 2) have.p.push(...m.p.slice(known)); } else this.marks.set(m.id, m);
      this.news += 1;
      this.tell();
      return;
    }
    if (p.t === 'mark') { this.join(p.m); this.news += 1; this.tell(); return; }
    if (p.t === 'del' && Array.isArray(p.ids)) {
      this.drop(p.ids.filter((id) => typeof id === 'string' && (this.side === 'mother' || sideOf(id) === 'mother')));
      this.news += 1;
      this.tell();
      return;
    }
    if (p.t === 'all' && Array.isArray(p.marks)) {
      if (Array.isArray(p.gone)) this.drop(p.gone.filter((id) => typeof id === 'string'));
      const before = this.marks.size;
      p.marks.forEach((m) => this.join(m));
      if (p.open === 'doctor' || p.open === 'mother') this.openedBy ??= p.open;
      if (this.marks.size !== before) this.news += 1;
      this.tell(this.marks.size !== before);
    }
  }

  private asked = 0;
  /** a piece went missing: once a second is enough, more of the same line is on its way */
  private askAgain() {
    if (Date.now() - this.asked < 1000) return;
    this.asked = Date.now();
    this.send({ t: 'ask' });
  }

  private join(raw: Mark) {
    const m = clean(raw);
    if (!m || this.gone.has(m.id) || this.marks.size >= MAX_MARKS || this.drawing?.id === m.id) return;
    const have = this.marks.get(m.id);
    if (!have || (m.p?.length ?? 0) > (have.p?.length ?? 0)) this.marks.set(m.id, m);
  }

  /** the marks under a finger, the newest first */
  at(x: number, y: number, reach = 16): Mark[] {
    return [...this.marks.values()].reverse().filter((m) => {
      if (m.text !== undefined) {
        const lines = wrapped(m);
        const w = Math.max(...lines.map((l) => { measure!.font = FONT; return measure!.measureText(l).width; }));
        return x >= m.x! - reach && x <= m.x! + w + reach && y >= m.y! - reach && y <= m.y! + lines.length * TEXT_LINE + reach;
      }
      const p = m.p!;
      if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i]; const dy = p[i + 3] - p[i + 1];
        const along = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(p[i] + along * dx - x, p[i + 1] + along * dy - y) <= reach) return true;
      }
      return false;
    });
  }
}

/** The whole sheet onto a canvas `width` pixels wide. */
export function paint(ctx: CanvasRenderingContext2D, width: number, board: Board, head: { left: string; right: string }, hide?: string) {
  const k = width / PAGE_W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textBaseline = 'top';
  ctx.font = '700 25px Manrope, "Noto Sans Bengali", "Nirmala UI", system-ui, sans-serif';
  ctx.fillStyle = '#077150';
  const dateW = ctx.measureText(head.right).width;
  ctx.fillText(head.left, 24, 18, PAGE_W - dateW - 80);
  ctx.fillText(head.right, PAGE_W - 24 - dateW, 18);
  ctx.fillRect(24, HEAD_H - 4, PAGE_W - 48, 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = LINE_W;
  for (const m of board.marks.values()) {
    if (m.id === hide) continue;
    ctx.strokeStyle = COLORS[m.c];
    ctx.fillStyle = COLORS[m.c];
    if (m.text !== undefined) {
      ctx.font = FONT;
      wrapped(m).forEach((line, i) => ctx.fillText(line, m.x!, m.y! + i * TEXT_LINE));
      continue;
    }
    const p = m.p!;
    if (p.length === 2) { ctx.beginPath(); ctx.arc(p[0], p[1], LINE_W * 0.7, 0, 7); ctx.fill(); continue; }
    // through the middles of the pieces, so a quick line is a curve and not corners
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i + 3 < p.length; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
  }
}

/** As a picture to file: large enough to print, small enough to send. */
export async function boardImage(board: Board, head: { left: string; right: string }): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = Math.round((1400 * PAGE_H) / PAGE_W);
  paint(canvas.getContext('2d')!, canvas.width, board, head);
  return canvas.toDataURL('image/jpeg', await leanQuality(canvas));
}
