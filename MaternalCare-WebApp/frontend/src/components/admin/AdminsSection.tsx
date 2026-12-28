import { useCallback, useState, type FormEvent } from 'react';
import { Check, Copy } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { api, FieldError, type AdminTeam } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ago, day, Loaded, Panel, Problem, Tag, useAdminData } from './kit';

const FIELD = 'h-11 w-full rounded-xl bg-white px-3 text-base text-ink ring-1 ring-ink/10 placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500 sm:text-sm';
const LABEL = 'block text-[13px] font-semibold text-ink-soft';
const wrong = (err: unknown) => (err instanceof Error ? err.message : 'That did not work');

/** Who is an admin. Adding, removing and restoring one asks for the password again. */
export function AdminsSection() {
  const { user } = useAuth();
  const state = useAdminData(useCallback(() => api.adminTeam(), []));
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancel = async (id: string) => {
    setError(null);
    try { state.setData(await api.cancelAdminInvite(id)); } catch (err) { setError(wrong(err)); }
  };

  return (
    <Loaded state={state}>
      {(d) => (
        <div className="space-y-4">
          <Panel title="Admins">
            <ul className="-my-1">
              {d.admins.map((a) => (
                <li key={a.id} className="border-b border-ink/[0.05] py-3 last:border-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 text-[13px]">
                      <span className="flex flex-wrap items-center gap-2">
                        <b className="text-sm text-ink">{a.name}</b>
                        {a.id === user?.id && <Tag>You</Tag>}
                        {a.removedAt && <Tag tone="bad">Removed</Tag>}
                      </span>
                      <span className="block break-all text-ink-soft">{a.email}</span>
                      <span className="block text-ink-muted">{a.removedAt ? `Removed ${day(a.removedAt)}` : a.lastLoginAt ? `Signed in ${ago(a.lastLoginAt)}` : 'Has not signed in yet'}{a.addedBy ? `, added by ${a.addedBy}` : ''}</span>
                    </div>
                    {a.id !== user?.id && asking !== a.id && (
                      <LiquidButton size="sm" variant="glass" onClick={() => setAsking(a.id)}>{a.removedAt ? 'Restore' : 'Remove'}</LiquidButton>
                    )}
                  </div>
                  {asking === a.id && <Confirm admin={a} onDone={(next) => { if (next) state.setData(next); setAsking(null); }} />}
                </li>
              ))}
            </ul>
          </Panel>

          <Invite onInvited={state.setData} />

          {d.invites.length > 0 && (
            <Panel title="Waiting invitations">
              {error && <Problem>{error}</Problem>}
              <ul className="-my-1">
                {d.invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-ink/[0.05] py-3 text-[13px] last:border-0">
                    <div className="min-w-0">
                      <b className="break-all text-sm text-ink">{i.email}</b>
                      <span className="block text-ink-muted">Invited by {i.invitedBy}. Ends {new Date(i.expiresAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                    </div>
                    <LiquidButton size="sm" variant="glass" onClick={() => void cancel(i.id)}>Cancel</LiquidButton>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </Loaded>
  );
}

function Invite({ onInvited }: { onInvited: (d: AdminTeam) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; link?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('invite-email') || '').trim();
    setBusy(true); setError(null); setDone(null); setCopied(false);
    try {
      const { team, link } = await api.inviteAdmin(email, String(data.get('own-password') || ''));
      onInvited(team);
      setDone({ email, link });
      form.reset();
    } catch (err) {
      setError(wrong(err));
      if (err instanceof FieldError && err.field) form.querySelector<HTMLInputElement>(err.field === 'password' ? '#own-password' : '#invite-email')?.focus();
    } finally { setBusy(false); }
  };
  const copy = async () => {
    if (!done?.link) return;
    try { await navigator.clipboard.writeText(done.link); setCopied(true); } catch { setError('Could not copy. Select the link and copy it by hand.'); }
  };
  return (
    <Panel title="Add an admin" sub="They get a link that works once, for 48 hours, and choose their own password.">
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-2">
        <label className={LABEL}>Their email
          <input id="invite-email" name="invite-email" type="email" required maxLength={254} autoComplete="off" className={`${FIELD} mt-1`} />
        </label>
        <label className={LABEL}>Your own password
          <input id="own-password" name="own-password" type="password" required maxLength={200} autoComplete="current-password" className={`${FIELD} mt-1`} />
        </label>
        <div className="sm:col-span-2"><LiquidButton type="submit" size="sm" disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</LiquidButton></div>
      </form>
      <div aria-live="polite">
        {error && <div className="mt-3"><Problem>{error}</Problem></div>}
        {done && !done.link && <p className="mt-3 text-[13px] font-semibold text-emerald-700">Sent to {done.email}.</p>}
        {done?.link && (
          <div className="mt-4 rounded-2xl bg-amber-500/10 p-4 text-[13px] text-ink-soft ring-1 ring-amber-500/25">
            <p><b className="text-ink">The email did not go out.</b> Give this link to {done.email} yourself, and to nobody else: whoever opens it first becomes the admin. It is shown only now.</p>
            <p className="mt-2 select-all break-all rounded-xl bg-white/80 p-2.5 font-mono text-[12px] text-ink">{done.link}</p>
            <LiquidButton size="sm" variant="glass" className="mt-2" onClick={() => void copy()}>{copied ? <><Check className="h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy link</>}</LiquidButton>
          </div>
        )}
      </div>
    </Panel>
  );
}

function Confirm({ admin, onDone }: { admin: AdminTeam['admins'][number]; onDone: (next?: AdminTeam) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = Boolean(admin.removedAt);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('confirm-password') || '');
    setBusy(true); setError(null);
    try { onDone(await (back ? api.restoreAdmin(admin.id, password) : api.removeAdmin(admin.id, password))); } catch (err) { setError(wrong(err)); setBusy(false); }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 rounded-2xl bg-ink/[0.03] p-4">
      <p className="text-[13px] text-ink-soft">{back ? 'They can sign in again with the password they had.' : 'They are signed out now and cannot sign in. Invitations they sent stop working. You can restore them later.'}</p>
      <label className={`${LABEL} mt-3 max-w-xs`}>Your own password
        <input autoFocus name="confirm-password" type="password" required maxLength={200} autoComplete="current-password" className={`${FIELD} mt-1`} />
      </label>
      {error && <div className="mt-3"><Problem>{error}</Problem></div>}
      <div className="mt-3 flex gap-2">
        <LiquidButton type="submit" size="sm" variant={back ? 'primary' : 'ruby'} disabled={busy}>{busy ? 'Saving…' : back ? 'Restore' : 'Remove'}</LiquidButton>
        <LiquidButton size="sm" variant="ghost" type="button" onClick={() => onDone()}>Cancel</LiquidButton>
      </div>
    </form>
  );
}
