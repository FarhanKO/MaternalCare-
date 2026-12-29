import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useSignup } from '@/i18n/signup';
import { KeyRound, LogIn, Mail } from 'lucide-react';

interface Props {
  /** the address she tried to sign up with; null when there is nothing to say */
  email: string | null;
  /** closes it with what she typed still there, ready for another address */
  onOtherEmail: () => void;
}

/**
 * Signing up with an email that already has an account.
 *
 * It was one red line under the email field. On the clinician's form that
 * field is far above the button just pressed, so nothing seemed to happen.
 * It opens in the middle of the screen on a phone too: a sheet at the bottom
 * edge is easy to miss.
 * The address travels to the next page in the router's state, never in the
 * web address, where it would be kept in the history.
 */
export function EmailTakenDialog({ email, onOtherEmail }: Props) {
  const { say } = useSignup();
  useEffect(() => {
    if (!email) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onOtherEmail(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [email, onOtherEmail]);

  return createPortal(
    <AnimatePresence>
      {email && (
        <motion.div
          className="fixed inset-0 z-[170] flex items-center justify-center p-5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
        >
          <button aria-label={say('Close')} tabIndex={-1} onClick={onOtherEmail} className="absolute inset-0 bg-ink/40 backdrop-blur-sm" />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="email-taken-title"
            aria-describedby="email-taken-text"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            className="relative max-h-full w-full max-w-sm overflow-y-auto rounded-4xl border border-white/70 bg-surface-raised p-6 text-center shadow-float"
          >
            <h2 id="email-taken-title" className="text-lg font-extrabold tracking-tight text-ink">{say('This email already has an account')}</h2>
            <p id="email-taken-text" className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
              <b className="break-all text-ink">{email}</b> {say('is already in use.')}
            </p>
            <div className="mt-5 space-y-2">
              <Link to="/signin" state={{ email }} autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3 text-sm font-bold text-white transition hover:bg-brand-700">
                <LogIn className="h-4 w-4" /> {say('Sign in')}
              </Link>
              <Link to="/forgot-password" state={{ email }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-ink/10 bg-white/70 py-3 text-sm font-bold text-ink transition hover:bg-white">
                <KeyRound className="h-4 w-4" /> {say('Forgot password')}
              </Link>
              <button type="button" onClick={onOtherEmail}
                className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold text-ink-soft transition hover:bg-white/70 hover:text-ink">
                <Mail className="h-4 w-4" /> {say('Use another email')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
