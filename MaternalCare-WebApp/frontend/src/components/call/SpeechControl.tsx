import { useEffect, useRef, useState } from 'react';
import { Captions, CaptionsOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { listen, type SpeechLang, type SpeechRoute } from './callSpeech';

const ON_KEY = 'maternalcare.call.speech';
const LANG_KEY = 'maternalcare.call.speechLang';

export interface CallSpeech {
  route: SpeechRoute | null;
  on: boolean;
  setOn: (v: boolean) => void;
  lang: SpeechLang;
  setLang: (l: SpeechLang) => void;
  state: 'idle' | 'heard' | 'trouble' | 'failed';
  /** stop now, sending the last words; the summary waits for them */
  stop: () => void;
}

/** This person's own words, as text, for as long as they are on the call unmuted. */
export function useCallSpeech({ callId, route, track, active }: {
  callId: string; route: SpeechRoute | null; track: MediaStreamTrack | undefined; active: boolean;
}): CallSpeech {
  const [on, setOnState] = useState(() => localStorage.getItem(ON_KEY) !== 'off');
  // most calls here are in Bangla, whatever language the screens are in
  const [lang, setLangState] = useState<SpeechLang>(() => (localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'bn'));
  const [state, setState] = useState<CallSpeech['state']>('idle');
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!route || !on || !active || !track || track.readyState !== 'live') return undefined;
    setState('idle');
    const l = listen(route, {
      callId, track, lang,
      onHeard: () => setState('heard'),
      onTrouble: (fatal) => setState(fatal ? 'failed' : 'trouble'),
    });
    stopRef.current = l.stop;
    return () => { stopRef.current = null; l.stop(); };
  }, [callId, route, on, active, track, lang]);

  return {
    route, on, lang, state,
    setOn: (v) => { localStorage.setItem(ON_KEY, v ? 'on' : 'off'); setOnState(v); },
    setLang: (l) => { localStorage.setItem(LANG_KEY, l); setLangState(l); },
    stop: () => stopRef.current?.(),
  };
}

/** Always in sight during a call: whether words are becoming text, and the switch for it. */
/**
 * `brief`: only its sign on a phone, where the whiteboard has the call's picture beside it.
 * `test`: the sound goes to a free service that keeps it.
 */
export function SpeechControl({ speech, brief = false, test = false }: { speech: CallSpeech; brief?: boolean; test?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const running = Boolean(speech.route) && speech.on && speech.state !== 'failed';
  const Icon = running ? Captions : CaptionsOff;
  const line = !speech.route ? t('call.speech.none') : speech.state === 'failed' && speech.on ? t('call.speech.failed')
    : speech.on ? t('call.speech.on') : t('call.speech.off');
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold transition-colors',
          running ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-black/35 text-white/90 hover:bg-black/45')}>
        <Icon className="h-3.5 w-3.5" /> <span className={cn(brief && 'max-sm:sr-only')}>{line}</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-[min(320px,calc(100vw-2rem))] rounded-2xl bg-white p-4 text-ink shadow-float">
          <p className="text-[13px] leading-relaxed">
            {t(speech.route === 'server' ? (test ? 'call.speech.aboutTest' : 'call.speech.aboutServer') : speech.route === 'browser' ? 'call.speech.aboutBrowser' : 'call.speech.aboutNone')}
          </p>
          {speech.route && (
            <>
              <label className="mt-3 flex items-center justify-between gap-3 text-[13.5px] font-bold">
                {t('call.speech.switch')}
                <input type="checkbox" role="switch" checked={speech.on} onChange={(e) => speech.setOn(e.target.checked)} className="h-5 w-5 accent-brand-600" />
              </label>
              <div className="mt-3 flex items-center justify-between gap-3 text-[13.5px] font-bold">
                {t('call.speech.lang')}
                <span className="flex rounded-xl bg-ink/[0.06] p-0.5">
                  {(['bn', 'en'] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={speech.lang === l} onClick={() => speech.setLang(l)}
                      className={cn('rounded-[10px] px-3 py-1.5 text-[12.5px] font-bold', speech.lang === l ? 'bg-brand-600 text-white' : 'text-ink-soft hover:text-ink')}>
                      {l === 'bn' ? 'বাংলা' : 'English'}
                    </button>
                  ))}
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
