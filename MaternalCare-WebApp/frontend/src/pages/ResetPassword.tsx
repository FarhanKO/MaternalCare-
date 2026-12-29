import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Lock, User } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { FloatingInput } from '@/components/ui/FloatingInput';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { useSignup } from '@/i18n/signup';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/**
 * Step 2 of a reset: the page the emailed link opens. The token is checked
 * first, so an expired link says so before she types a new password.
 *
 * An invitation to be an admin opens here too, as #invite=…: the part after
 * the # stays in the browser, so its token is in no server log.
 */
export function ResetPassword() {
  const [params] = useSearchParams();
  const [invite] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('invite') ?? '');
  // the admin's side of the app is in English, and so is the way into it
  const { say, said } = useSignup(invite ? 'en' : undefined);
  const token = invite || (params.get('token') ?? '');
  const [email, setEmail] = useState('');
  const navigate = useNavigate();
  const { signOut } = useAuth();
  // no token in the link at all → invalid straight away, no request
  const [valid, setValid] = useState<boolean | null>(token ? null : false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    (invite ? api.checkAdminInvite(invite).then((r) => setEmail(r.email)) : api.checkResetToken(token))
      .then(() => setValid(true)).catch(() => setValid(false));
  }, [token, invite]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const password = String(form.get('password') || '');
    const again = String(form.get('again') || '');
    if (password !== again) { setError('The two passwords do not match'); return; }
    setSubmitting(true);
    try {
      if (invite) {
        await api.acceptAdminInvite(invite, String(form.get('name') || ''), password);
        // whoever was signed in here before is not the new admin
        await signOut().catch(() => {});
      } else await api.resetPassword(token, password);
      navigate(invite ? '/signin?invited=1' : '/signin?reset=1', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work — try again');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <GlassCard className="w-full max-w-md p-7 sm:p-9">
        <Link to="/signin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> {say('Back to sign in')}
        </Link>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-ink">{invite ? 'Set up your admin account' : say('Choose a new password')}</h1>

        {valid === null && <p className="mt-4 text-sm text-ink-soft">{say('Checking your link…')}</p>}

        {valid === false && (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
              <span className="text-[12.5px] font-semibold text-ink-soft">
                {invite ? 'This invitation has expired, was cancelled or was already used. Ask an admin for a new one.' : say('This reset link has expired or was already used.')}
              </span>
            </div>
            {!invite && (
              <Link to="/forgot-password" className="text-sm font-semibold text-brand-600 hover:text-brand-700">
                {say('Send me a new link')}
              </Link>
            )}
          </div>
        )}

        {valid && (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <p className="text-sm text-ink-soft">
              {invite
                ? <>You will sign in as <b className="break-all text-ink">{email}</b>. Use at least 12 characters, with a letter and a number or symbol.</>
                : say('At least 8 characters, 12 for an admin, with a letter and a number or symbol. You will be signed out everywhere else.')}
            </p>
            {invite && (
              <FloatingInput id="name" name="name" label="Your full name" autoComplete="name" icon={<User className="h-[18px] w-[18px]" />} required />
            )}
            <FloatingInput id="password" name="password" label={say('New password')} type="password"
              autoComplete="new-password" icon={<Lock className="h-[18px] w-[18px]" />} required />
            <FloatingInput id="again" name="again" label={say('New password again')} type="password"
              autoComplete="new-password" icon={<Lock className="h-[18px] w-[18px]" />} required />
            {error && (
              <div className="flex items-start gap-2 rounded-2xl bg-rose-500/10 px-3.5 py-2.5 ring-1 ring-rose-500/25">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
                <span className="text-[12.5px] font-semibold text-ink-soft">{said(error)}</span>
              </div>
            )}
            <LiquidButton type="submit" size="lg" className="w-full">
              {submitting ? say('Saving…') : invite ? 'Create admin account' : say('Save new password')}
            </LiquidButton>
          </form>
        )}
      </GlassCard>
    </div>
  );
}
