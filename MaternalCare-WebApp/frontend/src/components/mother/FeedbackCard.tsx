import { useState } from 'react';
import { Check, MessageSquareHeart } from 'lucide-react';
import { ReasonDialog, type ReasonOption } from '@/components/ui/ReasonDialog';
import { api, type FeedbackKind } from '@/lib/api';
import { useT, type TKey } from '@/i18n';

const KINDS: (ReasonOption & { key: FeedbackKind })[] = [
  { key: 'problem', label: 'feedback.somethingIsNotWorking' },
  { key: 'idea', label: 'feedback.iHaveAnIdea' },
  { key: 'praise', label: 'feedback.somethingILike' },
  { key: 'other', label: 'feedback.somethingElse' },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Feedback about the app, from her profile straight to the admin page. The
 * line at the top of the form says who reads it.
 */
export function FeedbackCard({ open, onOpenChange }: Props) {
  const { t } = useT();
  const [sent, setSent] = useState(false);

  return (
    <div className="mt-5 rounded-2xl border border-white/60 bg-white/55 p-3.5">
      <div className="text-[13px] font-bold text-ink">{t('feedback.feedback')}</div>
      {/* always there, so a screen reader hears it fill */}
      <p role="status" className={sent ? 'mt-0.5 text-[11px] font-medium leading-relaxed text-ink-muted' : undefined}>
        {sent && t('feedback.thankYouYourFeedback')}
      </p>
      <button
        onClick={() => { setSent(false); onOpenChange(true); }}
        className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/60 bg-white/60 px-4 py-2.5 text-[13px] font-bold text-ink-soft shadow-soft transition hover:bg-white hover:text-ink"
      >
        {sent
          ? <Check className="h-4 w-4 text-emerald-600" strokeWidth={3} />
          : <MessageSquareHeart className="h-4 w-4 text-brand-600" />}
        {sent ? t('feedback.sendMoreFeedback') : t('feedback.giveFeedback')}
      </button>

      <ReasonDialog
        open={open}
        title={t('feedback.giveFeedback')}
        intro={t('feedback.thisGoesToThe')}
        options={KINDS.map((k) => ({ ...k, label: t(k.label as TKey) }))}
        noteRequired
        notePrompt={t('feedback.yourFeedback')}
        placeholder={t('feedback.whatHappenedOrWhat')}
        confirmLabel={t('feedback.sendFeedback')}
        tone="brand"
        onClose={() => onOpenChange(false)}
        onConfirm={async (kind, message) => {
          await api.sendFeedback(kind as FeedbackKind, message);
          setSent(true);
        }}
      />
    </div>
  );
}
