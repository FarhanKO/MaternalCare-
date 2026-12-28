import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Mic, MicOff, Phone, PhoneOff, Video } from 'lucide-react';
import type { LocalTrack } from 'livekit-client';
import { api, type CallKind } from '@/lib/api';
import { onBack } from '@/lib/backStack';
import { isNative } from '@/lib/native';
import { useT } from '@/i18n';
import { askForMedia, MediaError, type MediaProblem } from './callMedia';
import { useCall } from './CallProvider';
import { speechRoute } from './callSpeech';

/**
 * The whole screen, between pressing the button and being in the call: asks
 * for the microphone and camera, and says what to do if they are refused.
 */
export function CallGate({
  kind, name, waiting, onReady, onCancel,
}: {
  kind: CallKind;
  name: string;
  /** permission is given and the call is being set up */
  waiting: boolean;
  onReady: (tracks: LocalTrack[]) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const { role, capability } = useCall();
  // asked again here: her plan may have begun since she opened the app
  const [analysis, setAnalysis] = useState(capability?.analysis);
  useEffect(() => {
    if (role !== 'mother') return undefined;
    let here = true;
    api.getCallCapability().then((c) => { if (here) setAnalysis(c.analysis); }).catch(() => { /* what was known stays */ });
    return () => { here = false; };
  }, [role]);
  const heard = (role !== 'mother' || analysis === 'ok') && (capability?.speechTest || speechRoute(capability));
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const asked = useRef(false);

  const ask = useCallback(async (withCamera: boolean) => {
    setProblem(null);
    try {
      onReady(await askForMedia(kind, withCamera));
    } catch (err) {
      setProblem(err instanceof MediaError ? err.problem : 'no-mic');
    }
  }, [kind, onReady]);

  // straight away: the press that opened this screen is what allows asking
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void ask(true);
  }, [ask]);

  // "back" leaves only once there is something to give up on: pressed a moment
  // too early it would otherwise hang up on the person calling
  const back = useRef(() => {});
  back.current = () => { if (problem) onCancel(); };
  useEffect(() => onBack(() => back.current()), []);

  const what = kind === 'video' ? 'video' : 'audio';
  const title = problem ? t(`call.gate.${problem}.title`)
    : waiting ? t('call.gate.joining', { name })
      : t(`call.gate.ask.${what}`);
  const body = problem === 'blocked' ? t(isNative ? 'call.gate.blocked.app' : 'call.gate.blocked.web')
    : problem ? t(`call.gate.${problem}.body`)
      : waiting ? '' : t('call.gate.body');

  return (
    <motion.div
      role="dialog" aria-modal="true" aria-label={title}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[145] grid place-items-center overflow-y-auto bg-gradient-to-b from-[#0a8a63] via-[#077150] to-[#044e38] px-6 py-[max(2rem,env(safe-area-inset-top))] text-center text-white"
    >
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-4" aria-hidden>
          <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-brand-600 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)]">
            {problem ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
          </span>
          {kind === 'video' && (
            <span className="grid h-20 w-20 place-items-center rounded-full bg-white text-brand-600 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)]">
              <Video className="h-8 w-8" />
            </span>
          )}
        </div>

        <h2 className="mt-8 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
        {body && <p className="mx-auto mt-3 max-w-sm text-[15px] leading-relaxed text-white/90">{body}</p>}
        {!problem && heard && (
          <p className="mx-auto mt-3 max-w-sm text-[13.5px] leading-relaxed text-white/85">{t(capability?.speechTest ? 'call.gate.speechTest' : role === 'mother' ? 'call.gate.speech' : 'call.gate.speechDoctor')}</p>
        )}
        {!problem && <Loader2 className="mx-auto mt-7 h-7 w-7 animate-spin text-white/80" aria-hidden />}

        <div className="mt-9 flex flex-col items-center gap-3">
          {problem && problem !== 'unsupported' && (
            <button type="button" onClick={() => void ask(true)}
              className="inline-flex w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3.5 text-[15px] font-bold text-brand-700 transition hover:bg-white/90">
              <Phone className="h-5 w-5" /> {t('call.gate.retry')}
            </button>
          )}
          {problem && problem !== 'unsupported' && kind === 'video' && (
            <button type="button" onClick={() => void ask(false)}
              className="w-full max-w-xs rounded-2xl px-5 py-3 text-[14.5px] font-bold text-white ring-1 ring-white/50 transition hover:bg-white/10">
              {t('call.gate.micOnly')}
            </button>
          )}
          <button type="button" onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-[14.5px] font-bold text-white/90 transition hover:bg-white/10 hover:text-white">
            <PhoneOff className="h-[18px] w-[18px]" /> {t('call.ctl.cancel')}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
