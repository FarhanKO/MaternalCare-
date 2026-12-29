import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { api, FieldError, type ContactInfo } from '@/lib/api';
import { savedName, useT, type TKey } from '@/i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

type Field = 'name' | 'email' | 'phone' | 'password';

const FIELD = 'mt-1 h-12 w-full rounded-2xl border border-brand-200 bg-white/80 px-4 text-base font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-500 focus:ring-4 focus:ring-brand-500/20';

/**
 * Her name, email and phone, which nothing else in the profile can change.
 * The email is what she signs in with, so a new one asks for her password.
 */
export function EditInfoDialog({ open, onClose, onSaved }: Props) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && <Sheet key="edit-info" onClose={onClose} onSaved={onSaved} />}
    </AnimatePresence>,
    document.body,
  );
}

function Sheet({ onClose, onSaved }: Omit<Props, 'open'>) {
  const { t } = useT();
  const [saved, setSaved] = useState<ContactInfo | null>(null);
  const [draft, setDraft] = useState({ name: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);

  useEffect(() => {
    let gone = false;
    api.getContact()
      .then((c) => {
        if (gone) return;
        setSaved(c);
        setDraft({ name: c.name, email: c.email ?? '', phone: c.phone ?? '', password: '' });
      })
      .catch((err) => { if (!gone) setError({ text: err instanceof Error ? savedName(t, err.message) : t('editInfo.failed') }); });
    return () => { gone = true; };
  }, [t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const newEmail = saved !== null && draft.email.trim().toLowerCase() !== (saved.email ?? '').toLowerCase();
  const changed = saved !== null && (newEmail || draft.name.trim() !== saved.name || draft.phone.trim() !== (saved.phone ?? ''));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.updateContact({
        name: draft.name, email: draft.email, phone: draft.phone, ...(newEmail ? { password: draft.password } : {}),
      });
      onSaved();
    } catch (err) {
      setError({
        field: err instanceof FieldError ? err.field : undefined,
        text: err instanceof Error ? savedName(t, err.message) : t('editInfo.failed'),
      });
      setBusy(false);
    }
  };

  const field = (key: Field, label: TKey, type: string, autoComplete: string) => {
    const wrong = error?.field === key;
    return (
      <div>
        <label htmlFor={`info-${key}`} className="text-[12.5px] font-bold text-ink-soft">{t(label)}</label>
        <input
          id={`info-${key}`}
          type={type}
          value={draft[key]}
          autoComplete={autoComplete}
          maxLength={key === 'name' ? 60 : key === 'phone' ? 40 : key === 'email' ? 254 : 200}
          disabled={saved === null}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `info-${key}-error` : undefined}
          onChange={(e) => { setDraft((d) => ({ ...d, [key]: e.target.value })); if (wrong) setError(null); }}
          className={FIELD}
        />
        {wrong && <p id={`info-${key}-error`} role="alert" className="mt-1 text-[12.5px] font-semibold text-rose-700">{error.text}</p>}
      </div>
    );
  };

  return (
    <motion.div
      className="fixed inset-0 z-[170] flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
    >
      <button aria-label={t('reason.close')} onClick={() => !busy && onClose()} className="absolute inset-0 bg-ink/40 backdrop-blur-sm" />
      <motion.form
        noValidate
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={t('profile.editInfo')}
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        className="relative max-h-[92%] w-full max-w-md overflow-y-auto rounded-4xl border border-white/70 bg-surface-raised p-6 shadow-float"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-extrabold tracking-tight text-ink">{t('profile.editInfo')}</h2>
          <button type="button" onClick={() => !busy && onClose()} aria-label={t('reason.close')}
            className="grid h-10 w-10 place-items-center rounded-xl text-ink-faint transition hover:bg-white/70 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3.5">
          {field('name', 'editInfo.name', 'text', 'name')}
          {field('phone', 'editInfo.phone', 'tel', 'tel')}
          {field('email', 'editInfo.email', 'email', 'email')}
          {newEmail && (
            <div className="space-y-3 rounded-2xl bg-brand-500/[0.07] p-3.5">
              <p className="text-[12.5px] font-medium leading-relaxed text-ink-soft">{t('editInfo.emailNote')}</p>
              {field('password', 'editInfo.password', 'password', 'current-password')}
            </div>
          )}
        </div>

        {error && !(['name', 'email', 'phone', 'password'].includes(error.field ?? '')) && (
          <p role="alert" className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-[12.5px] font-semibold text-rose-700">{error.text}</p>
        )}

        <button type="submit" disabled={!changed || busy || (newEmail && !draft.password)}
          className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}{t('profile.save')}
        </button>
      </motion.form>
    </motion.div>
  );
}
