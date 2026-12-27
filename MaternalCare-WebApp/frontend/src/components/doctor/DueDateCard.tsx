import { useEffect, useState } from 'react';
import { CalendarHeart, Loader2, Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDay } from '@/data/vaccines';
import type { Patient } from '@/data/doctor';

/** A day this many days from today, as YYYY-MM-DD where the reader is. */
const dayFromNow = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

/**
 * The expected delivery date, for the doctor to set and change. Shown for a
 * pregnant patient only — the server refuses it for anyone else too. The date
 * goes straight to the pink card on her dashboard.
 */
export function DueDateCard({ patient, onPatient }: { patient: Patient; onPatient: (p: Patient) => void }) {
  const due = patient.due;
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setOpen(false); setError(null); }, [patient.id]);
  if (!due) return null;

  const save = async (work: () => Promise<Patient>) => {
    setBusy(true);
    setError(null);
    try {
      onPatient(await work());
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the date');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-3">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-rose-600">
          <CalendarHeart className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-ink-muted">Expected delivery date</div>
          <div className="text-[15px] font-extrabold leading-tight text-ink">{due.date ? fmtDay(due.date) : 'Not set'}</div>
          {due.date && (
            <div className="text-[11px] font-medium text-ink-muted">
              {due.byDoctor ? `Set by ${due.doctor ?? 'her doctor'}` : 'From the dates she gave'}
            </div>
          )}
        </div>
        {!open && (
          <button
            type="button"
            onClick={() => { setDate(due.date ?? ''); setError(null); setOpen(true); }}
            className="inline-flex min-h-[40px] flex-none items-center gap-1.5 rounded-xl bg-white px-3 text-[12px] font-bold text-rose-700 ring-1 ring-rose-500/20 transition hover:bg-rose-50"
          >
            <Pencil className="h-3.5 w-3.5" /> {due.date ? 'Edit' : 'Add'}
          </button>
        )}
      </div>

      {open && (
        <form
          className="mt-3 space-y-2 border-t border-rose-500/15 pt-3"
          onSubmit={(e) => { e.preventDefault(); if (date) save(() => api.setPatientDueDate(patient.id, date)); }}
        >
          <input
            type="date"
            aria-label="Expected delivery date"
            required
            value={date}
            min={dayFromNow(-28)}
            max={dayFromNow(280)}
            onChange={(e) => setDate(e.target.value)}
            className="block w-full rounded-xl border border-ink/10 bg-white px-3 py-2 text-[13px] font-semibold text-ink"
          />
          <p className="text-[11px] font-medium leading-relaxed text-ink-muted">
            She sees this on her dashboard. Her week and vaccine dates follow it.
          </p>
          {error && <p role="alert" className="text-[11.5px] font-semibold text-rose-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy || !date}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 text-[12px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save date
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
              className="min-h-[40px] rounded-xl bg-white px-3 text-[12px] font-bold text-ink-muted ring-1 ring-ink/10 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
          {due.byDoctor && (
            <button
              type="button"
              onClick={() => save(() => api.clearPatientDueDate(patient.id))}
              disabled={busy}
              className="min-h-[36px] text-[12px] font-bold text-ink-muted underline underline-offset-4 hover:text-ink disabled:opacity-50"
            >
              {due.own ? `Go back to her own date, ${fmtDay(due.own)}` : 'Remove this date'}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
