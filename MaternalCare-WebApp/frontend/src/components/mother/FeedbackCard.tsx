import { useState } from 'react';
import { Check, MessageSquareHeart } from 'lucide-react';
import { ReasonDialog, type ReasonOption } from '@/components/ui/ReasonDialog';
import { api, type FeedbackKind } from '@/lib/api';

const KINDS: (ReasonOption & { key: FeedbackKind })[] = [
  { key: 'problem', label: 'Something is not working' },
  { key: 'idea', label: 'I have an idea' },
  { key: 'praise', label: 'Something I like' },
  { key: 'other', label: 'Something else' },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Feedback about the app, from her profile straight to the admin page.
 *
 * It says who reads it because the panel around it is about her doctors: a
 * symptom typed in here would reach nobody who can help with it.
 */
export function FeedbackCard({ open, onOpenChange }: Props) {
  const [sent, setSent] = useState(false);

  return (
    <div className="mt-5 rounded-2xl border border-white/60 bg-white/55 p-3.5">
      <div className="text-[13px] font-bold text-ink">Feedback</div>
      <p role="status" className="mt-0.5 text-[11px] font-medium leading-relaxed text-ink-muted">
        {sent
          ? 'Thank you. Your feedback has been sent to the MaternalCare+ team.'
          : 'Tell the MaternalCare+ team what is not working, or what would help you.'}
      </p>
      <button
        onClick={() => { setSent(false); onOpenChange(true); }}
        className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/60 bg-white/60 px-4 py-2.5 text-[13px] font-bold text-ink-soft shadow-soft transition hover:bg-white hover:text-ink"
      >
        {sent
          ? <Check className="h-4 w-4 text-emerald-600" strokeWidth={3} />
          : <MessageSquareHeart className="h-4 w-4 text-brand-600" />}
        {sent ? 'Send more feedback' : 'Give feedback'}
      </button>

      <ReasonDialog
        open={open}
        title="Give feedback"
        intro="This goes to the MaternalCare+ team, with your name and email."
        options={KINDS}
        noteRequired
        notePrompt="Your feedback"
        placeholder="What happened, or what would you like to see?"
        confirmLabel="Send feedback"
        tone="brand"
        footnote="Your doctor does not see this. For anything about your health, message your doctor, or use SOS in an emergency."
        onClose={() => onOpenChange(false)}
        onConfirm={async (kind, message) => {
          await api.sendFeedback(kind as FeedbackKind, message);
          setSent(true);
        }}
      />
    </div>
  );
}
