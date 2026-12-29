import { startTransition, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Activity, AlertCircle, ArrowLeft, ArrowRight, Check, Mail, Lock, ShieldCheck, Server } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { FloatingInput } from '@/components/ui/FloatingInput';
import { spring, fadeUp, staggerContainer } from '@/lib/motion';
import { api } from '@/lib/api';
import { landingFor, useAuth } from '@/lib/auth';
import { useSignup } from '@/i18n/signup';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { loadPortal } from '@/lib/portals';
import {
  isNative, normaliseServerUrl, serverLabel, setServerUrl,
} from '@/lib/native';

export function SignIn() {
  /*
   * The Android build compiles the server address in (MaternalCare-App's
   * `npm run apk` sets VITE_API_URL), so the app connects on its own and
   * this form is email and password only. The address box remains for a
   * build made without one.
   */
  const fixedServer = Boolean(import.meta.env.VITE_API_URL);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { acceptSession, user } = useAuth();
  const { say, said } = useSignup();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string; email?: string } };
  // a clinician arrives here straight from a registration that really did
  // write their row; landing them on a blank form with no acknowledgement
  // reads as though it failed
  const [params] = useSearchParams();
  const justRegistered = params.get('registered') === '1';
  const justInvited = params.get('invited') === '1';
  const justReset = params.get('reset') === '1' || justInvited;

  const from = location.state?.from;

  /** Already signed in and arriving here — send her where she was going. */
  useEffect(() => {
    if (user) navigate(landingFor(user.role, from), { replace: true });
  }, [user, navigate, from]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const form = new FormData(e.currentTarget);
    const email = String(form.get('email') || '').trim();
    const password = String(form.get('password') || '');
    if (!email || !password) {
      setError(!email && !password ? 'Please sign in with your email and password.'
        : email ? 'Please enter your password.' : 'Please enter your email address.');
      e.currentTarget.querySelector<HTMLInputElement>(email ? '#password' : '#email')?.focus();
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      /*
       * The app asks where the server is on the same form. Inside the APK
       * "localhost" is the phone, so the address cannot be assumed; it is
       * remembered, and only needs typing again if the server moves.
       */
      if (isNative && fixedServer) {
        // the address is in the build; forget anything an older build kept
        await setServerUrl(null);
      } else if (isNative) {
        const url = normaliseServerUrl(String(form.get('server') || ''));
        if (!url) throw new Error('Enter the address of your MaternalCare+ server');
        await setServerUrl(url);
      }
      const signed = await api.login(email, password);
      // the portal's code first, so this form is replaced by the portal and
      // not by a loading screen; if it fails to load the route asks again
      await loadPortal[signed.role]?.().catch(() => {});
      /*
       * Back to whatever she was trying to open, if the guard sent her here.
       * Otherwise the portal her role belongs to — a clinician landing on the
       * mother's dashboard would only bounce off its guard.
       */
      startTransition(() => {
        acceptSession(signed);
        navigate(landingFor(signed.role, from), { replace: true });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work — try again');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        transition={spring}
        className="glass-strong ring-gradient grid w-full max-w-5xl overflow-hidden rounded-[2rem] shadow-glass-lg md:grid-cols-2"
      >
        {/* brand / visual panel */}
        <div className="relative hidden overflow-hidden md:block">
          <img src="/hero/slide1.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-br from-brand-700/80 via-brand-800/70 to-[#0a1226]/85" />
          <div className="relative flex h-full flex-col justify-between p-10">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 backdrop-blur-md">
                <Activity className="h-[18px] w-[18px] text-white" strokeWidth={2.4} />
              </span>
              <span className="text-[17px] font-bold tracking-tight text-white">MaternalCare+</span>
            </Link>

            <div>
              <p className="max-w-sm font-serif text-3xl font-medium italic leading-snug text-white">
                {say('“For the healthiest mother, and the brightest future for every child.”')}
              </p>
              <div className="mt-8 flex items-center gap-3 text-white/85">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15 backdrop-blur-md">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div className="text-sm">
                  <div className="font-semibold text-white">{say('Private & secure by design')}</div>
                  <div className="text-white/70">{say('Your health data stays encrypted and yours.')}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* form panel */}
        <div className="px-7 py-10 sm:px-12 sm:py-14">
          <div className="mb-8 flex items-center justify-between">
            {/* the app has no landing page to go back to; it opens here */}
            {isNative ? (
              <span className="inline-flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700">
                  <Activity className="h-4 w-4 text-white" strokeWidth={2.4} />
                </span>
                <span className="text-[15px] font-bold tracking-tight text-ink">MaternalCare+</span>
              </span>
            ) : (
              <>
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
                >
                  <ArrowLeft className="h-4 w-4" /> {say('Back')}
                </Link>
                <Link to="/" className="inline-flex items-center gap-2 md:hidden">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700">
                    <Activity className="h-4 w-4 text-white" strokeWidth={2.4} />
                  </span>
                </Link>
              </>
            )}
            <LanguageSwitch />
          </div>

          <motion.div variants={staggerContainer(0.08)} initial="hidden" animate="visible">
            <motion.h1 variants={fadeUp} className="text-3xl font-extrabold tracking-tight text-ink">
              {say('Welcome')}{' '}
              <span className="font-serif text-[1.1em] font-medium italic text-brand-600">{say('back')}</span>
            </motion.h1>
            <motion.p variants={fadeUp} className="mt-2 text-[15px] text-ink-soft">
              {say('Sign in to continue your care journey.')}
            </motion.p>

            {justReset && (
              <motion.div
                variants={fadeUp}
                role="status"
                className="mt-6 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"
              >
                <Check className="mt-0.5 h-4 w-4 flex-none" strokeWidth={3} />
                <span>{justInvited ? 'Your admin account is ready. Sign in with it here.' : say('Your password has been changed. Sign in with the new one.')}</span>
              </motion.div>
            )}
            {justRegistered && (
              <motion.div
                variants={fadeUp}
                className="mt-6 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800"
              >
                <Check className="mt-0.5 h-4 w-4 flex-none" strokeWidth={3} />
                <span>
                  You are registered. An admin now checks your licence with the medical
                  council; mothers can find and book you once it is verified. You can sign
                  in and set up your profile meanwhile.
                </span>
              </motion.div>
            )}

            <motion.form variants={fadeUp} onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
              {isNative && !fixedServer && (
                <FloatingInput
                  id="server"
                  label="Server address"
                  type="text"
                  autoComplete="off"
                  required
                  defaultValue={serverLabel() ?? ''}
                  hint="The MaternalCare+ server this phone should talk to — e.g. 192.168.0.12:3000"
                  icon={<Server className="h-[18px] w-[18px]" />}
                />
              )}
              <FloatingInput
                id="email"
                label={say('Email address')}
                type="email"
                autoComplete="email"
                required
                defaultValue={location.state?.email}
                icon={<Mail className="h-[18px] w-[18px]" />}
              />
              <FloatingInput
                id="password"
                label={say('Password')}
                type="password"
                autoComplete="current-password"
                required
                icon={<Lock className="h-[18px] w-[18px]" />}
              />

              {/* the message has its own space whether or not there is one, so
                  the box never changes size when it comes or goes */}
              <div className="flex min-h-[40px] items-start justify-between gap-4 px-1">
                <div role="alert" className="flex min-w-0 items-start gap-1.5 text-[13px] font-semibold leading-snug text-rose-700">
                  {error && (<><AlertCircle className="mt-px h-4 w-4 flex-none" />{said(error)}</>)}
                </div>
                <Link to="/forgot-password" state={{ email: location.state?.email }} className="flex-none text-sm font-semibold text-brand-600 hover:text-brand-700">
                  {say('Forgot password?')}
                </Link>
              </div>

              <LiquidButton
                type="submit"
                size="lg"
                className="mt-2 w-full"
                iconRight={<ArrowRight className="h-[18px] w-[18px]" />}
              >
                {say(submitting ? 'Signing in…' : 'Sign in')}
              </LiquidButton>
            </motion.form>
            {/* the "single sign-on" button had no action behind it; removed until there is one */}

            <motion.p variants={fadeUp} className="mt-8 text-center text-sm text-ink-soft">
              {say('New to MaternalCare+?')}{' '}
              <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
                {say('Create an account')}
              </Link>
            </motion.p>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
