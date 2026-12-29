import { ChevronDown } from 'lucide-react';
import { useT } from '@/i18n';

/** How many rows a long list opens with, and how many each press adds. */
export const LIST_PAGE = 5;

/** "Load 5 more" under a list that is only partly shown. Renders nothing once it all is. */
export function LoadMore({ shown, total, onMore }: {
  shown: number; total: number; onMore: () => void;
}) {
  const { t } = useT();
  if (total <= shown) return null;
  return (
    <div className="mt-3 flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onMore}
        className="inline-flex w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-white/70 bg-white/70 py-3 text-[12.5px] font-bold text-ink-soft transition hover:bg-white hover:text-ink active:scale-[0.98]"
      >
        <ChevronDown className="h-4 w-4" />
        {t('loadMore.loadMore', { shown: Math.min(LIST_PAGE, total - shown) })}
      </button>
      <span className="text-[10.5px] font-semibold text-ink-faint">{t('loadMore.showingOf', { shown, total })}</span>
    </div>
  );
}
