import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, BadgeCheck, Check, Copy, ExternalLink, FileText, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { FileImage } from '@/components/ui/FileImage';
import { cn } from '@/lib/cn';
import { saveFromApi } from '@/lib/files';
import { api, type AdminDoctor, type IdentityWay } from '@/lib/api';
import type { DegreeLevel, DoctorDegree, DoctorProof, ProofKind, RegisterCheck } from '@/data/care';
import { ago, day, Problem } from './kit';

type State = 'pending' | 'verified' | 'rejected' | 'all';

const TABS: { key: State; label: string }[] = [
  { key: 'pending', label: 'Waiting' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];
const LEVEL: { key: DegreeLevel; label: string }[] = [
  { key: 'basic', label: 'Basic medical degree (MBBS)' },
  { key: 'diploma', label: 'Diploma (DGO, DCH, MPH)' },
  { key: 'doctorate', label: 'Doctorate or membership (MD, MS)' },
  { key: 'fellowship', label: 'Fellowship (FCPS, MRCOG)' },
  { key: 'other', label: 'Other: shown, not ranked' },
];
const IDENTITY: { key: IdentityWay; label: string }[] = [
  { key: 'photo', label: 'Their picture matches the photo on the register' },
  { key: 'video', label: 'I saw them on a video call, with their card' },
  { key: 'workplace', label: 'Their hospital confirmed it, on a number I found myself' },
];
const PICTURE: Record<ProofKind, string> = {
  certificate: 'Certificate', 'business-card': 'Business card', 'licence-card': 'Council card', 'id-card': 'ID card', selfie: 'Their photo',
};
const CHECKED: Record<string, string> = {
  register: 'Register answered', verified: 'Verified', rejected: 'Rejected', 'degree-confirmed': 'Degree confirmed', 'degree-refused': 'Degree refused',
  'change-accepted': 'Change accepted', 'change-refused': 'Change refused',
};
const ANSWER: Record<RegisterCheck['result'], string> = {
  match: 'bg-emerald-500/10 text-emerald-800', 'other-name': 'bg-rose-500/10 text-rose-800', 'not-found': 'bg-rose-500/10 text-rose-800', inactive: 'bg-rose-500/10 text-rose-800',
  'bad-number': 'bg-amber-500/10 text-amber-900', 'by-hand': 'bg-ink/[0.05] text-ink-soft', unavailable: 'bg-amber-500/10 text-amber-900',
};

const input = 'w-full rounded-xl border border-ink/10 bg-white/80 px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-brand-500/40';
const small = 'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-bold ring-1 transition disabled:opacity-50';
const plain = cn(small, 'bg-white/80 text-ink-soft ring-ink/10 hover:bg-white hover:text-ink');

/** Today in the register's sense: a licence that runs out within a month is checked again. */
const endsSoon = (iso: string | null | undefined) => Boolean(iso) && new Date(`${iso}T00:00:00`).getTime() - Date.now() < 30 * 86400000;

/**
 * Checking a clinician: the licence, then each degree. A register that
 * answers programs has been asked already; the others are opened from here
 * with the number copied. Until the licence is verified the clinician is not
 * listed and not bookable; a degree nobody confirmed is shown to no mother.
 */
export function Licences({ pending, onPending }: { pending: number; onPending: (n: number) => void }) {
  const [state, setState] = useState<State>('pending');
  const [doctors, setDoctors] = useState<AdminDoctor[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api.adminDoctors(state)
    .then((r) => { setDoctors(r.doctors); onPending(r.pending); setError(null); })
    .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the list')), [state, onPending]);
  useEffect(() => { void load(); }, [load]);

  return (
    <>
      <div className="flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={state === t.key} onClick={() => setState(t.key)}
            className={cn('rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition',
              state === t.key ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white/60 text-ink-soft ring-ink/10 hover:text-ink')}>
            {t.label}{t.key === 'pending' && pending ? ` (${pending})` : ''}
          </button>
        ))}
      </div>
      {error && <div className="mt-4"><Problem>{error}</Problem></div>}
      <div className="mt-6 space-y-4">
        {doctors === null && !error && <p className="text-sm text-ink-muted">Loading…</p>}
        {doctors?.length === 0 && <GlassCard className="p-6 text-sm text-ink-muted">Nobody here.</GlassCard>}
        {doctors?.map((d) => <DoctorCard key={d.id} doctor={d} onDone={load} />)}
      </div>
    </>
  );
}

type Run = (what: string, work: () => Promise<unknown>) => Promise<boolean>;

function DoctorCard({ doctor: d, onDone }: { doctor: AdminDoctor; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run: Run = async (what, work) => {
    setBusy(what); setError(null);
    try { await work(); await onDone(); return true; } catch (err) { setError(err instanceof Error ? err.message : 'That did not work'); return false; } finally { setBusy(null); }
  };
  const p = d.proposed && !d.proposed.refused ? d.proposed : null;
  return (
    <GlassCard className="p-5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 break-words text-base font-bold text-ink">{d.name}</span>
        {d.verification === 'verified' && <BadgeCheck className="h-4 w-4 flex-none text-emerald-600" aria-label="Verified" />}
        {d.verification === 'rejected' && <XCircle className="h-4 w-4 flex-none text-rose-600" aria-label="Rejected" />}
        {d.verification === 'pending' && <ShieldAlert className="h-4 w-4 flex-none text-amber-600" aria-label="Waiting" />}
      </div>
      <p className="mt-0.5 break-words text-[13px] text-ink-soft">{[d.specialty, `${d.years} ${d.years === 1 ? 'year' : 'years'}`, d.phone, d.email].filter(Boolean).join(' · ')}</p>
      <p className="mt-0.5 text-[13px] text-ink-soft">Charges ৳{d.feeBdt} a visit{d.visitMinutes ? ` of ${d.visitMinutes} minutes` : ''}, ৳{d.chatFeeBdt} for {d.chatDays} days of messaging{d.feesSet ? '' : ' (worked out, not set by them)'}</p>
      {d.rejectionNote && <p className="mt-1 text-[13px] font-semibold text-rose-700">Rejected: {d.rejectionNote}</p>}

      {p && <Change doctor={d} change={p} busy={busy} run={run} />}
      <Licence doctor={d} busy={busy} run={run} />

      <Part title="Degrees">
        {d.degrees.length === 0 && <p className="text-[13px] text-ink-muted">None given.</p>}
        <ul className="divide-y divide-ink/[0.07]">{d.degrees.map((g) => <Degree key={`${g.id}-${g.status}`} doctorId={d.id} degree={g} busy={busy} run={run} />)}</ul>
        {d.proofs.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">{d.proofs.map((x) => <Picture key={x.id} proof={x} />)}</div>
        )}
        {d.proofs.some((x) => x.kind === 'business-card') && <p className="mt-2 text-[12px] text-ink-muted">A business card is printed by its owner. Read the degrees off it, then confirm them somewhere else.</p>}
      </Part>

      {error && <div className="mt-4"><Problem>{error}</Problem></div>}
      {d.checks.length > 0 && (
        <details className="mt-4 text-[12.5px]">
          <summary className="cursor-pointer font-semibold text-ink-muted hover:text-ink">What was checked ({d.checks.length})</summary>
          <ul className="mt-2 space-y-1.5 text-ink-soft">
            {d.checks.map((c) => <li key={c.id}><strong className="text-ink">{CHECKED[c.what] ?? c.what}</strong>{c.detail ? `: ${c.detail}` : ''} <span className="text-ink-muted">({c.by ?? 'automatic'}, {ago(c.at)})</span></li>)}
          </ul>
        </details>
      )}
    </GlassCard>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-4 border-t border-ink/[0.07] pt-4"><h3 className="mb-2 text-[13px] font-extrabold text-ink">{title}</h3>{children}</section>;
}

function Licence({ doctor: d, busy, run }: { doctor: AdminDoctor; busy: string | null; run: Run }) {
  const again = d.verification === 'verified' && endsSoon(d.licenseExpiresOn);
  const [open, setOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [onRegister, setOnRegister] = useState(false);
  const [sameName, setSameName] = useState(false);
  const [identity, setIdentity] = useState<IdentityWay | null>(null);
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const r = d.register;
  const check = d.registerCheck;

  const copy = async () => {
    try { await navigator.clipboard.writeText(r?.search ?? ''); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { /* the number is on screen */ }
  };
  const asking = open || d.verification === 'pending' || again;
  return (
    <Part title="Licence">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[15px] font-bold text-ink">{d.licenseNo ?? '–'}</span>
        <span className="text-[12.5px] text-ink-muted">{[r?.council, r?.country].filter(Boolean).join(', ')}</span>
        {d.licenseExpiresOn && <span className={cn('text-[12.5px] font-semibold', again ? 'text-amber-800' : 'text-ink-muted')}>valid until {day(d.licenseExpiresOn)}</span>}
      </div>
      {check && check.result !== 'by-hand' && (
        <div className={cn('mt-2 rounded-xl px-3 py-2 text-[12.5px] font-semibold', ANSWER[check.result])}>
          {check.says}
          {check.found && <div className="mt-0.5 font-medium">{[check.found.name, check.found.credential, ...check.found.specialties].filter(Boolean).join(' · ')}{check.found.licences.length > 0 && <div>State licences: {check.found.licences.join(', ')}</div>}</div>}
        </div>
      )}
      {d.licenseCountry === 'US' && <p className="mt-2 text-[12.5px] text-ink-soft">An NPI shows who the doctor is, not that a state licence is current. Look the state licence up too.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {r?.url ? (
          <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => void copy()} className={plain}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? `${r.search} copied` : `Copy the number and open the register`} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : <p className="text-[12.5px] text-ink-soft">No register to open. Ask the doctor to have their council email you a certificate of good standing.</p>}
        {r?.check === 'auto' && (
          <button type="button" className={plain} disabled={busy !== null} onClick={() => void run('lookup', () => api.lookUpDoctor(d.id))}>
            <RefreshCw className={cn('h-3.5 w-3.5', busy === 'lookup' && 'animate-spin')} /> Ask the register again
          </button>
        )}
        {!asking && <button type="button" className={plain} onClick={() => setOpen(true)}>{d.verification === 'verified' ? 'Check it again' : 'Check it now'}</button>}
        {d.verification === 'verified' && !rejecting && <button type="button" className={plain} onClick={() => setRejecting(true)}>Take off the list</button>}
      </div>

      {asking && !rejecting && (
        <div className="mt-3 space-y-2.5 rounded-2xl bg-white/55 p-3.5 text-[13px] text-ink">
          <Tick on={onRegister} set={setOnRegister}>The number is on the register and still valid</Tick>
          <Tick on={sameName} set={setSameName}>The name there is <strong>{d.name}</strong></Tick>
          <fieldset>
            <legend className="mb-1 font-bold">How do you know this is really them?</legend>
            {IDENTITY.map((w) => (
              <label key={w.key} className="flex cursor-pointer items-start gap-2 py-1">
                <input type="radio" name={`who-${d.id}`} checked={identity === w.key} onChange={() => setIdentity(w.key)} className="mt-0.5 h-4 w-4 accent-brand-600" /> {w.label}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-2 sm:grid-cols-[11rem_1fr]">
            <label className="block"><span className="mb-1 block text-[12px] font-semibold text-ink-soft">Valid until, if shown</span><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={input} /></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold text-ink-soft">Note, if any</span><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={input} /></label>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <LiquidButton size="sm" disabled={busy !== null || !onRegister || !sameName || !identity}
              onClick={() => { if (identity) void run('verify', () => api.verifyDoctor(d.id, { onRegister, sameName, identity, expiresOn: until || undefined, note: note || undefined })).then((ok) => { if (ok) setOpen(false); }); }}>
              {busy === 'verify' ? 'Saving…' : 'Verify'}
            </LiquidButton>
            {d.verification === 'pending' && <LiquidButton size="sm" variant="glass" onClick={() => { setRejecting(true); setNote(''); }}>Reject</LiquidButton>}
          </div>
        </div>
      )}
      {rejecting && (
        <Reason label="Why? The clinician will see this." placeholder="Licence number not found on the register" button="Confirm rejection" busy={busy === 'reject'}
          onCancel={() => setRejecting(false)} onSend={(why) => run('reject', () => api.rejectDoctor(d.id, why)).then((ok) => { if (ok) setRejecting(false); })} />
      )}
    </Part>
  );
}

function Tick({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex cursor-pointer items-start gap-2"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" /><span>{children}</span></label>;
}

function Reason({ label, placeholder, button, busy, onSend, onCancel }: { label: string; placeholder: string; button: string; busy: boolean; onSend: (why: string) => Promise<void>; onCancel: () => void }) {
  const [why, setWhy] = useState('');
  return (
    <div className="mt-3 space-y-2">
      <label className="block"><span className="mb-1 block text-[13px] font-semibold text-ink">{label}</span>
        <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={2} maxLength={300} placeholder={placeholder} className={input} /></label>
      <div className="flex gap-2">
        <LiquidButton size="sm" disabled={busy || why.trim().length < 5} onClick={() => void onSend(why)}>{busy ? 'Saving…' : button}</LiquidButton>
        <LiquidButton size="sm" variant="glass" onClick={onCancel}>Cancel</LiquidButton>
      </div>
    </div>
  );
}

function Change({ doctor: d, change, busy, run }: { doctor: AdminDoctor; change: NonNullable<AdminDoctor['proposed']>; busy: string | null; run: Run }) {
  const [refusing, setRefusing] = useState(false);
  const rows: [string, string, string][] = [
    ...(change.name !== undefined ? [['Name', d.name, change.name] as [string, string, string]] : []),
    ...(change.specialty !== undefined ? [['Specialty', d.specialty, change.specialty] as [string, string, string]] : []),
    ...(change.years !== undefined ? [['Years', String(d.years), String(change.years)] as [string, string, string]] : []),
  ];
  return (
    <Part title="Wants to change">
      <ul className="space-y-1 text-[13px] text-ink-soft">{rows.map(([k, from, to]) => <li key={k}>{k}: {from} → <strong className="text-ink">{to}</strong></li>)}</ul>
      {refusing ? (
        <Reason label="Why not? The clinician will see this." placeholder="Not the name on the register" button="Refuse" busy={busy === 'change'} onCancel={() => setRefusing(false)}
          onSend={(why) => run('change', () => api.decideDoctorChange(d.id, { accept: false, note: why })).then(() => undefined)} />
      ) : (
        <div className="mt-2 flex gap-2">
          <LiquidButton size="sm" disabled={busy !== null} onClick={() => void run('change', () => api.decideDoctorChange(d.id, { accept: true }))}>{busy === 'change' ? 'Saving…' : 'Accept'}</LiquidButton>
          <LiquidButton size="sm" variant="glass" onClick={() => setRefusing(true)}>Refuse</LiquidButton>
        </div>
      )}
    </Part>
  );
}

function Degree({ doctorId, degree: g, busy, run }: { doctorId: string; degree: DoctorDegree; busy: string | null; run: Run }) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<DegreeLevel>(g.level);
  const [note, setNote] = useState('');
  const decide = (confirm: boolean) => void run(g.id, () => api.decideDegree(doctorId, g.id, { confirm, level, note }));
  return (
    <li className="py-2.5 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 break-words text-[14px] font-bold text-ink">{g.title}</span>
        <span className={cn('text-[12px] font-bold', g.status === 'confirmed' ? 'text-emerald-700' : g.status === 'refused' ? 'text-rose-700' : 'text-amber-700')}>
          {g.status === 'confirmed' ? 'confirmed' : g.status === 'refused' ? 'refused' : 'not checked'}
        </span>
        {g.institution && <span className="text-[12.5px] text-ink-muted">{g.institution}</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          {g.file && <Picture proof={g.file} />}
          <button type="button" className={plain} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{g.status === 'claimed' ? 'Check' : 'Change'}</button>
        </span>
      </div>
      {g.note && <p className="mt-0.5 text-[12.5px] text-ink-muted">{g.note}</p>}
      {g.warning && g.status !== 'refused' && <p className="mt-1 flex items-start gap-1.5 text-[12.5px] font-semibold text-amber-800"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" /> {g.warning}</p>}
      {open && (
        <div className="mt-2 space-y-2 rounded-2xl bg-white/55 p-3.5">
          {g.source
            ? <a href={g.source.url} target="_blank" rel="noopener noreferrer" className={plain}>Open the {g.source.name} <ExternalLink className="h-3.5 w-3.5" /></a>
            : g.level !== 'basic' && <p className="text-[12.5px] text-ink-soft">No public list for this one. Look at the certificate, or ask the university’s controller of examinations.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-[12px] font-semibold text-ink-soft">What it counts as</span>
              <select value={level} onChange={(e) => setLevel(e.target.value as DegreeLevel)} className={input}>{LEVEL.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-[12px] font-semibold text-ink-soft">Where you saw it, or why not</span>
              <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={g.source?.name ?? 'Certificate'} className={input} /></label>
          </div>
          <div className="flex gap-2">
            <LiquidButton size="sm" disabled={busy !== null || note.trim().length < 3} onClick={() => decide(true)}>{busy === g.id ? 'Saving…' : 'Confirm'}</LiquidButton>
            <LiquidButton size="sm" variant="glass" disabled={busy !== null || note.trim().length < 3} onClick={() => decide(false)}>Refuse</LiquidButton>
          </div>
        </div>
      )}
    </li>
  );
}

/** Opens in place, so it works in the Android app too; a PDF is handed over as a file. */
function Picture({ proof }: { proof: DoctorProof }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const pdf = proof.mime === 'application/pdf';
  const name = PICTURE[proof.kind];
  return (
    <span className={open ? 'basis-full' : undefined}>
      <button type="button" className={plain} aria-expanded={pdf ? undefined : open}
        onClick={() => { if (pdf) void saveFromApi(proof.url, `${proof.kind}-${proof.id}.pdf`).catch(() => setFailed(true)); else setOpen((o) => !o); }}>
        <FileText className="h-3.5 w-3.5" /> {open ? `Hide ${name.toLowerCase()}` : name}
      </button>
      {failed && <span className="ml-2 text-[12px] font-semibold text-rose-700">Could not be opened</span>}
      {open && !failed && <FileImage path={proof.url} alt={name} onFail={() => setFailed(true)} className="mt-2 max-h-[28rem] w-full rounded-2xl bg-ink/[0.05] object-contain" />}
    </span>
  );
}
