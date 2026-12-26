import { useNavigate } from 'react-router-dom';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { useProfile } from '@/context/ProfileContext';
import { useT } from '@/i18n';
import type { LifeStage } from '@/lib/api';

/**
 * "What describes you now?"
 *
 * Every rule in the app follows her life stage, and until now she could only
 * say it once, at sign-up. A woman whose baby had arrived stayed "42 weeks
 * pregnant", and one who had lost the pregnancy was still counted down to a
 * due date and asked about kicks.
 *
 * After a loss there is no questionnaire: one answer, and everything about the
 * week and the baby stops. The others open their own questions, because a birth
 * date is what the rest of the dashboard is worked out from.
 */
const CHOICES: Exclude<LifeStage, 'general'>[] = ['new-mother', 'pregnant', 'loss', 'parent', 'planning'];

export function StageChange({ open, onClose, onChanged }: {
  open: boolean;
  onClose: () => void;
  /** after a change that needed no questions */
  onChanged: () => void;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const { stage, setStage } = useProfile();

  return (
    <ReasonDialog
      open={open}
      tone="brand"
      title={t('stage.change.title')}
      intro={t('stage.change.intro')}
      options={CHOICES.filter((s) => s !== stage).map((s) => ({
        key: s, label: t(`stage.${s}.label`), hint: t(`stage.${s}.hint`),
      }))}
      withNote={false}
      confirmLabel={t('stage.change.confirm')}
      onClose={onClose}
      onConfirm={async (next) => {
        if (next === 'loss') {
          await setStage('loss');
          onChanged();
        } else navigate(`/onboarding?stage=${next}&edit=1`);
      }}
    />
  );
}
