import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check, Dumbbell, Lock, Pill, Send, Stethoscope, Syringe, TestTube, Trash2, X,
} from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import {
  formatDay, formatTime, KIND_COLOR, KIND_SUGGESTIONS, type Reminder, type ReminderKind,
} from '@/data/reminders';
import type { Patient } from '@/data/doctor';

const KINDS: { key: ReminderKind; label: string; icon: any; tint: string }[] = [
  { key: 'test', label: 'Test', icon: TestTube, tint: '#22b8c4' },
  { key: 'medicine', label: 'Medicine', icon: Pill, tint: '#8b7bf3' },
  { key: 'doctor', label: 'Appointment', icon: Stethoscope, tint: '#3f66f0' },
  { key: 'vaccination', label: 'Vaccine', icon: Syringe, tint: '#f6b93b' },
  { key: 'exercise', label: 'Exercise', icon: Dumbbell, tint: '#2fbf9b' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

interface Props {
  patient: Patient | null;
  onClose: () => void;
}

/**
 * Lets a clinician schedule a test, medicine, appointment, vaccine or exercise
 * straight onto the mother's account. Writes through the same reminders API the
 * mother's own dashboard reads; the server tags it with the signed-in
 * clinician, so the name on it cannot be anyone else's.
 *
 * Opens by asking the server what is already scheduled and whether this
 * clinician may assign — a request she has not had accepted, or care that has
 * ended, is explained up front instead of failing on Send.
 */
export function AssignModal({ patient, onClose }: Props) {
  const [kind, setKind] = useState<ReminderKind>('test');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('09:00');
  const [repeat, setRepeat] = useState<'once' | 'daily' | 'weekly'>('once');
  const [state, setState] = useState<'idle' | 'saving' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [scheduled, setScheduled] = useState<Reminder[]>([]);
  // null while the server has not answered yet
  const [access, setAccess] = useState<{ canAssign: boolean; reason: string | null } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    if (!patient) return;
    setKind('test'); setTitle(''); setNote(''); setDate(todayISO());
    setTime('09:00'); setRepeat('once'); setState('idle'); setError('');
    setScheduled([]); setAccess(null); setRemoving(null);
    let cancelled = false;
    api.getPatientReminders(patient.id)
      .then((r) => {
        if (cancelled) return;
        setScheduled(r.data);
        setAccess({ canAssign: r.canAssign, reason: r.reason });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // let her try; the server still decides on Send
        setAccess({ canAssign: true, reason: null });
        setError(e instanceof Error ? e.message : 'Could not load what is already scheduled');
      });
    return () => { cancelled = true; };
  }, [patient]);

  const withdraw = async (r: Reminder) => {
    if (!patient) return;
    setRemoving(r.id); setError('');
    try {
      await api.unassignFromPatient(patient.id, r.id);
      setScheduled((list) => list.filter((x) => x.id !== r.id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not remove that');
    } finally {
      setRemoving(null);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && patient && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [patient, onClose]);

  const send = async () => {
    if (!patient) return;
    if (state === 'saving' || access?.canAssign === false) return;
    const finalTitle = title.trim() || KINDS.find((k) => k.key === kind)!.label;
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    const due = new Date(y, m - 1, d, hh, mm);
    if (!date || !time || Number.isNaN(due.getTime())) {
      setState('error'); setError('Choose a date and a time');
      return;
    }
    // the server refuses these too; saying so here saves a round trip
    if (repeat === 'once' && due.getTime() < Date.now() - 5 * 60 * 1000) {
      setState('error'); setError('That time has already passed');
      return;
    }
    setState('saving'); setError('');
    try {
      // writes to this patient's own account, not the current session user
      await api.assignToPatient(patient.id, {
        kind, title: finalTitle, note: note.trim() || undefined, at: due.toISOString(), repeat,
      });
      setState('sent');
      setTimeout(onClose, 1400);
    } catch (e: any) {
      setState('error');
      setError(e?.message ?? 'Could not reach the server');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {patient && (
        <motion.div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.22 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            role="dialog" aria-modal="true" aria-label={`Assign care to ${patient.name}`}
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-4xl shadow-float"
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-ink">Assign to {patient.name}</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  This appears on her Reminders page straight away.
                </p>
              </div>
              <button onClick={onClose} aria-label="Close"
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-6 pb-2">
              {state === 'sent' ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                  className="py-10 text-center"
                >
                  <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-glow">
                    <Check className="h-8 w-8 text-white" strokeWidth={3} />
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-ink">Sent to {patient.name.split(' ')[0]}</h3>
                  <p className="mt-1 text-sm text-ink-muted">It is now on her Reminders page.</p>
                </motion.div>
              ) : (
                <>
                  {access?.canAssign === false && (
                    <div role="status" className="mb-4 flex items-start gap-2 rounded-2xl bg-amber-500/12 px-3.5 py-2.5 text-[12px] font-semibold text-amber-800 ring-1 ring-amber-500/25">
                      <Lock className="mt-0.5 h-3.5 w-3.5 flex-none" />
                      <span>{access.reason ?? 'You cannot assign care to this patient right now'}</span>
                    </div>
                  )}

                  {scheduled.length > 0 && (
                    <div className="mb-5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Already scheduled</div>
                      <ul className="mt-2 space-y-1.5">
                        {scheduled.map((r) => (
                          <li key={r.id} className="flex items-center gap-2.5 rounded-2xl bg-white/60 px-3 py-2">
                            <span className="h-2 w-2 flex-none rounded-full" style={{ background: KIND_COLOR[r.kind] }} />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12px] font-bold text-ink">{r.title}</div>
                              <div className="truncate text-[11px] text-ink-muted">
                                {formatDay(new Date(r.at))} · {formatTime(new Date(r.at))}
                                {r.repeat && r.repeat !== 'once' ? ` · ${r.repeat}` : ''}
                                {!r.mine && r.assignedBy ? ` · from ${r.assignedBy}` : ''}
                              </div>
                            </div>
                            {r.mine && (
                              <button onClick={() => withdraw(r)} disabled={removing === r.id}
                                aria-label={`Remove ${r.title}`}
                                className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-40">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <fieldset disabled={access?.canAssign === false} className="contents">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">What are you assigning?</div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {KINDS.map((k) => (
                      <button key={k.key} onClick={() => setKind(k.key)}
                        className={cn('flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 transition',
                          kind === k.key ? 'border-peach-500/40 bg-peach-500/10' : 'border-white/60 bg-white/60 hover:bg-white')}>
                        <span className="grid h-9 w-9 place-items-center rounded-xl"
                          style={{ background: `${k.tint}1f`, color: k.tint }}>
                          <k.icon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="text-[11px] font-bold text-ink">{k.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="mt-4">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Details</label>
                    <input value={title} onChange={(e) => setTitle(e.target.value)}
                      placeholder={KINDS.find((k) => k.key === kind)!.label}
                      className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-peach-400 focus:ring-2 focus:ring-peach-500/20" />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {KIND_SUGGESTIONS[kind].map((sug) => (
                        <button key={sug} onClick={() => setTitle(sug)}
                          className={cn('rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                            title === sug ? 'border-peach-500/40 bg-peach-500/15 text-peach-700'
                              : 'border-white/60 bg-white/60 text-ink-soft hover:bg-white')}>
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Instructions for her</label>
                    <input value={note} onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. fast for 8 hours beforehand"
                      className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-peach-400 focus:ring-2 focus:ring-peach-500/20" />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Date</label>
                      <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-3 text-sm font-semibold text-ink outline-none focus:border-peach-400" />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Time</label>
                      <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-2xl border border-white/60 bg-white/70 px-3 text-sm font-semibold text-ink outline-none focus:border-peach-400" />
                    </div>
                  </div>

                  <div className="mt-4">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">Repeat</label>
                    <div className="mt-1.5 flex gap-1.5">
                      {(['once', 'daily', 'weekly'] as const).map((rp) => (
                        <button key={rp} onClick={() => setRepeat(rp)}
                          className={cn('flex-1 rounded-xl px-3 py-2 text-[11px] font-bold capitalize ring-1 transition',
                            repeat === rp ? 'bg-peach-500/15 text-peach-700 ring-peach-500/25'
                              : 'bg-white/60 text-ink-muted ring-transparent hover:text-ink')}>
                          {rp}
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && (
                    <div role="alert" className="mt-4 rounded-2xl bg-rose-500/12 px-3.5 py-2.5 text-[12px] font-semibold text-rose-700 ring-1 ring-rose-500/25">
                      {error}
                    </div>
                  )}

                  </fieldset>

                  <p className="mt-4 text-[11px] leading-relaxed text-ink-faint">
                    She will see this tagged as assigned by you. Only you can remove it while
                    you are caring for her.
                  </p>
                </>
              )}
            </div>

            {state !== 'sent' && (
              <div className="flex items-center justify-between gap-2 border-t border-white/50 px-6 py-4">
                <LiquidButton variant="ghost" onClick={onClose}>Cancel</LiquidButton>
                <LiquidButton variant="peach" onClick={send} icon={<Send className="h-4 w-4" />}
                  disabled={state === 'saving' || access === null || access.canAssign === false}>
                  {state === 'saving' ? 'Sending…' : 'Send to patient'}
                </LiquidButton>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
