import { Link } from 'react-router-dom';
import { useT } from '@/i18n';

/**
 * On the Free plan: what a paid one would do here. What it reads stands
 * between ** in the words, and is shown in red: her prescriptions, her
 * reports or her call.
 */
export function PlanNote({ text, onOpen }: { text: string; onOpen?: () => void }) {
  const { t } = useT();
  return (
    <div className="mb-2.5 flex items-center gap-3 rounded-xl border border-brand-500/40 bg-brand-500/[0.09] py-2 pl-3 pr-2">
      <p className="min-w-0 flex-1 text-[12px] leading-snug text-ink-soft">
        {text.split('**').map((part, i) => (i % 2 ? <strong key={i} className="font-bold text-red-700">{part}</strong> : part))}
      </p>
      <Link to="/plans" onClick={onOpen} className="inline-flex h-8 flex-none items-center rounded-lg bg-brand-600 px-3 text-[11.5px] font-bold text-white transition hover:bg-brand-700">{t('plans.see')}</Link>
    </div>
  );
}
