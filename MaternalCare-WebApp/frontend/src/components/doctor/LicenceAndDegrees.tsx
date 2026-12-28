import { useState } from 'react';
import { BadgeCheck, Clock, Loader2, Plus, Trash2, XCircle } from 'lucide-react';
import { api, FieldError } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { Doctor, DoctorDegree, ProofKind } from '@/data/care';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { LicenceFields, type LicenceAnswer } from './LicenceFields';
import { PictureSlot } from './PictureSlot';

const DEGREE: Record<DoctorDegree['status'], { text: string; tone: string; icon: typeof Clock }> = {
  claimed: { text: 'Being checked. Mothers do not see it yet.', tone: 'text-amber-700', icon: Clock },
  confirmed: { text: 'Confirmed', tone: 'text-emerald-700', icon: BadgeCheck },
  refused: { text: 'Not confirmed', tone: 'text-rose-700', icon: XCircle },
};

const CARDS: { kind: ProofKind; label: string; hint: string; face?: boolean; until?: 'verified' }[] = [
  { kind: 'business-card', label: 'Business card', hint: 'One that lists all your degrees' },
  { kind: 'licence-card', label: 'Medical council card', hint: 'With your registration number' },
  { kind: 'id-card', label: 'National ID or passport', hint: 'Deleted once you are verified', until: 'verified' },
  { kind: 'selfie', label: 'A photo of you', hint: 'Compared with the council’s photo, then deleted', face: true, until: 'verified' },
];

/** What an admin checks, as the clinician sees it: their licence, each degree, and pictures that help. */
export function LicenceAndDegrees({ doctor, onDoctor }: { doctor: Doctor; onDoctor: (d: Doctor) => void }) {
  const verified = doctor.verification === 'verified';
  const [licence, setLicence] = useState<LicenceAnswer>({ country: doctor.licenseCountry ?? 'BD', council: doctor.licenseCouncil ?? '', number: doctor.licenseNo ?? '' });
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  const run = async (what: string, work: () => Promise<Doctor>) => {
    setBusy(what); setError(null);
    try { onDoctor(await work()); return true; } catch (err) {
      setError({ field: err instanceof FieldError ? err.field : undefined, message: err instanceof Error ? err.message : 'That did not work' });
      return false;
    } finally { setBusy(null); }
  };
  const changed = licence.number !== doctor.licenseNo || licence.country !== doctor.licenseCountry || licence.council !== (doctor.licenseCouncil ?? '');
  const proof = (kind: ProofKind) => doctor.proofs?.find((p) => p.kind === kind);
  const heading = 'text-[15px] font-extrabold tracking-tight text-ink';

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="your-licence">
        <h2 id="your-licence" className={heading}>Your licence</h2>
        {verified ? (
          <p className="mt-2 flex items-start gap-2 rounded-2xl bg-emerald-500/10 px-4 py-3 text-[13px] font-semibold text-emerald-800">
            <BadgeCheck className="mt-0.5 h-4 w-4 flex-none" />
            <span>{doctor.register?.label} {doctor.licenseNo} is verified{doctor.licenseExpiresOn ? `, valid until ${doctor.licenseExpiresOn}` : ''}.</span>
          </p>
        ) : (
          <>
            <p className={cn('mt-1 text-[13px] leading-relaxed', doctor.verification === 'rejected' ? 'font-semibold text-rose-700' : 'text-ink-soft')}>
              {doctor.verification === 'rejected' ? doctor.rejectionNote : 'An admin is checking it. You can still correct it here.'}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><LicenceFields value={licence} onChange={setLicence} error={error} /></div>
            {(changed || doctor.verification === 'rejected') && <LiquidButton size="sm" variant="peach" className="mt-3" disabled={busy !== null}
              onClick={() => void run('licence', () => api.updateMyDoctor(changed
                ? { licenseCountry: licence.country, licenseCouncil: licence.council, licenseNo: licence.number } : { resubmit: true }))}>
              {busy === 'licence' ? 'Sending…' : changed ? 'Save and send for checking' : 'Send for checking again'}
            </LiquidButton>}
          </>
        )}
      </section>

      <section aria-labelledby="your-degrees">
        <h2 id="your-degrees" className={heading}>Your degrees</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">Add one at any time. Mothers see it once an admin has confirmed it.</p>
        <ul className="mt-3 space-y-2.5">
          {doctor.degrees?.map((d) => {
            const s = DEGREE[d.status];
            return (
              <li key={d.id} className="grid gap-2 rounded-2xl border border-white/60 bg-white/55 px-4 py-3 sm:grid-cols-[1fr_10.5rem] sm:gap-3">
                <div className="flex min-w-0 items-start gap-1">
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-[14px] font-bold text-ink">{d.title}</div>
                    <div className={cn('mt-0.5 flex items-start gap-1 text-[12px] font-semibold', s.tone)}>
                      <s.icon className="mt-0.5 h-3.5 w-3.5 flex-none" /> <span>{d.status === 'refused' && d.note ? `${s.text}: ${d.note}` : s.text}</span>
                    </div>
                  </div>
                  {!(verified && d.level === 'basic' && d.status !== 'refused') && (
                    <button type="button" disabled={busy !== null} onClick={() => void run(d.id, () => api.removeMyDegree(d.id))} aria-label={`Remove ${d.title}`}
                      className="grid h-9 w-9 flex-none place-items-center rounded-xl text-ink-faint transition hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-40">
                      {busy === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  )}
                </div>
                {d.status === 'claimed' && (
                  <PictureSlot of={`${d.title} certificate`} has={d.file !== null}
                    onPick={async (f) => onDoctor(await api.addMyProof({ degreeId: d.id, file: f }))}
                    onRemove={async () => { if (d.file) onDoctor(await api.removeMyProof(d.file.id)); }} />
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_10.5rem] sm:gap-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="Another degree" placeholder="Another degree"
            className="h-11 w-full min-w-0 rounded-2xl border border-ink/10 bg-white/70 px-4 text-[14px] font-medium text-ink outline-none focus:border-peach-500 focus:bg-white focus:ring-4 focus:ring-peach-500/15" />
          <PictureSlot of="new degree certificate" has={Boolean(file)} onPick={setFile} onRemove={() => setFile(undefined)} />
        </div>
        <LiquidButton size="sm" variant="glass" className="mt-2" disabled={busy !== null || title.trim().length < 2} icon={<Plus className="h-4 w-4" />}
          onClick={() => void run('degree', () => api.addMyDegree({ title, file })).then((ok) => { if (ok) { setTitle(''); setFile(undefined); } })}>
          {busy === 'degree' ? 'Adding…' : 'Add degree'}
        </LiquidButton>
      </section>

      <section aria-labelledby="your-pictures">
        <h2 id="your-pictures" className={heading}>Pictures that make the check quicker</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">None is required. Only you and our admins can open them.</p>
        <ul className="mt-3 space-y-3">
          {CARDS.filter((c) => !(verified && c.until === 'verified')).map((c) => {
            const p = proof(c.kind);
            return (
              <li key={c.kind} className="grid gap-2 sm:grid-cols-[1fr_10.5rem] sm:gap-3">
                <div className="min-w-0 sm:pt-0.5"><div className="text-[13.5px] font-bold text-ink">{c.label}</div><div className="text-[12px] font-medium text-ink-muted">{c.hint}</div></div>
                <PictureSlot of={c.label} has={Boolean(p)} crop={!c.face} onPick={async (f) => onDoctor(await api.addMyProof({ kind: c.kind, file: f }))}
                  onRemove={async () => { if (p) onDoctor(await api.removeMyProof(p.id)); }} />
              </li>
            );
          })}
        </ul>
      </section>
      {error && !['licenseNo', 'licenseCountry', 'licenseCouncil'].includes(error.field ?? '') && <p role="alert" className="text-[12.5px] font-semibold text-rose-600">{error.message}</p>}
    </div>
  );
}
