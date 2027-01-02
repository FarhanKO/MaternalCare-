import { Languages } from 'lucide-react';
import { LANGUAGES, useT, type Lang } from '@/i18n';
import { cn } from '@/lib/cn';

/** English / Bangla: for the whole app, or for one document when it is given `value` and `onPick`. */
export function LanguageSwitch({ className, value, onPick }: { className?: string; value?: Lang; onPick?: (l: Lang) => void }) {
  const app = useT();
  const { t } = app;
  const lang = value ?? app.lang;
  const setLang = onPick ?? app.setLang;
  return (
    <div
      role="group"
      aria-label={t('lang.title')}
      className={cn('inline-flex h-9 items-center gap-0.5 rounded-xl bg-white/50 p-0.5 text-[12px] font-semibold', className)}
    >
      <Languages className="mx-1.5 h-3.5 w-3.5 text-ink-faint" aria-hidden />
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => setLang(l.code)}
          aria-pressed={lang === l.code}
          className={cn(
            'rounded-lg px-2 py-1 transition-colors duration-150',
            lang === l.code ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-soft hover:text-ink',
          )}
        >
          {l.code === 'en' ? 'EN' : l.label}
        </button>
      ))}
    </div>
  );
}
