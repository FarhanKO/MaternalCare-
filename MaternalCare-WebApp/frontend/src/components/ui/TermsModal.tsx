import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import { TermsContent, TermsTabs } from '@/components/ui/TermsContent';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { useT, type Lang } from '@/i18n';
import { TERMS_VERSION, TERMS_WORDS, type TermsPart, type TermsReader } from '@/data/terms';

interface Props {
  open: boolean;
  onClose: () => void;
  /** which tab opens first */
  part?: TermsPart;
  /** section to land on */
  focus?: string;
  /** whose document: a mother's or a doctor's */
  reader?: TermsReader;
  accent?: 'blue' | 'peach';
  /**
   * What this account agreed to, when it registered. Shown so a person can
   * see at a glance whether the document has moved on since.
   */
  accepted?: { version: string | null; at: string | null };
}

/**
 * The terms and privacy notice, over whatever screen asked for them.
 *
 * Opened from the registration form (so the form she has half filled in is
 * still there when she closes it) and from the profile panel. The same
 * content is at /terms as a page, linked from the footer and from here.
 *
 * It opens in the language of the app. The switch here changes this document
 * alone: the doctor's screens are in English, and a doctor may still want to
 * read what they agree to in Bangla.
 */
export function TermsModal({
  open, onClose, part = 'terms', focus, reader = 'mother', accent = 'blue', accepted,
}: Props) {
  const app = useT();
  const [lang, setLang] = useState<Lang>(app.lang);
  const [tab, setTab] = useState<TermsPart>(part);

  // re-open on the tab the caller asked for, not the one left from last time
  useEffect(() => { if (open) setTab(part); }, [open, part]);
  useEffect(() => { if (open) setLang(app.lang); }, [open, app.lang]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && open && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  const words = TERMS_WORDS[lang];
  const acceptedLine = accepted && (
    accepted.version
      ? (accepted.version === TERMS_VERSION ? words.agreedCurrent : words.agreedOlder)
        .replace('{was}', accepted.version)
        .replace('{v}', TERMS_VERSION)
        .replace('{date}', new Date(accepted.at!).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
      : words.notRecorded
  );

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[140] flex items-center justify-center p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.2 } }}
        >
          <motion.div
            className="absolute inset-0 bg-ink/45"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            role="dialog" aria-modal="true" aria-label={words.heading}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-4xl"
          >
            <div className="border-b border-white/60 px-6 pb-4 pt-6 sm:px-8">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 text-lg font-extrabold tracking-tight text-ink sm:text-xl">{words.heading}</h2>
                <LanguageSwitch value={lang} onPick={setLang} className="flex-none [&>svg]:hidden" />
                <button
                  type="button"
                  onClick={onClose} aria-label={words.close}
                  className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition-colors hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {acceptedLine && (
                <p className="mt-1 text-[11.5px] font-semibold text-ink-muted">{acceptedLine}</p>
              )}
              <div className="mt-3">
                <TermsTabs part={tab} onChange={setTab} accent={accent} lang={lang} />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
              <TermsContent part={tab} reader={reader} lang={lang} focus={tab === part ? focus : undefined} compact />
            </div>

            <div className="border-t border-white/60 px-6 py-3 text-right sm:px-8">
              <Link
                to={`/terms?for=${reader}&lang=${lang}${tab === 'privacy' ? '#privacy' : ''}`}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-soft underline decoration-ink-faint/40 underline-offset-4 hover:text-ink"
              >
                {words.asPage} <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
