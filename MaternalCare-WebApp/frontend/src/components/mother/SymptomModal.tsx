import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowRight, Baby, Check, ChevronLeft, Lightbulb, Mic, Plus, Stethoscope,
  Trash2, X,
} from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { AITextLoading } from '@/components/ui/AITextLoading';
import { BeamsBackground } from '@/components/ui/BeamsBackground';
import { cn } from '@/lib/cn';
import { savedName, useT } from '@/i18n';
import { useCauses } from '@/lib/causes';
import { api } from '@/lib/api';
import {
  COMMON_SYMPTOMS, hear, INTENSITIES, INTENSITY_LABEL, isUrgent, nameIn,
  type Intensity, type Symptom,
} from '@/data/symptoms';
import { CHILD_COMMON_SYMPTOMS, childUrgent } from '@/data/childSymptoms';
import {
  buildAdvice, buildChildAdvice, childDoctorReport, doctorReport, TONE_CLASS,
  type Advice, type Handover,
} from '@/lib/health';
import { atLeast, urgency, worst, type Readings } from '@clinical';
import { assessChild, assessPerson, type PersonInput } from '@/lib/person';
import { UrgentCare } from '@/components/mother/UrgentCare';

const INTENSITY_CLASS: Record<Intensity, string> = {
  mild: 'bg-emerald-500/15 text-emerald-700 ring-emerald-500/25',
  mid: 'bg-brand-500/15 text-brand-700 ring-brand-500/25',
  high: 'bg-amber-500/15 text-amber-700 ring-amber-500/25',
  severe: 'bg-rose-500/15 text-rose-700 ring-rose-500/25',
};

/** what the server will store as a name */
const MAX_NAME = 80;

const uid = () => `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

type Phase = 'review' | 'log' | 'thinking' | 'analysis';

interface Props {
  open: boolean;
  onClose: () => void;
  initial: Symptom[];
  onSave: (list: Symptom[]) => void;
  /**
   * What the rules need to know about her: stage, week, readings, history. A
   * symptom is judged against it, because bleeding at week 8, at week 34 and
   * ten days after a birth are three different things.
   */
  person: PersonInput;
  /**
   * The child, when there is one on the account. Their age decides how
   * urgently several symptoms are treated: a fever means something different
   * at three weeks and at three years.
   */
  child?: { name: string; ageMonths: number } | null;
  initialChild?: Symptom[];
  onSaveChild?: (list: Symptom[]) => void;
  /** a blood pressure or temperature found in what she typed, to be filed as a reading */
  onReadings?: (r: { mother: Readings; child: Readings }) => void;
}

/** One symptom explained: how fast, then what helps, then what it could be. */
function AdviceCard({ a, say }: { a: Advice; say: (line: string) => string }) {
  const { t } = useT();
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="overflow-hidden rounded-2xl border border-white/60 bg-white/60">
      <div className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-bold ring-1', TONE_CLASS[a.tone])}>
        {a.urgent && <AlertTriangle className="h-4 w-4 flex-none" />}
        {a.title}
        <span className="ml-auto flex-none text-[11px] font-bold opacity-80">
          {t('symptoms.day', { daysPresent: a.daysPresent })}
        </span>
      </div>

      <div className="px-4 py-3">
        <div className={cn('rounded-xl px-3 py-2 text-[12.5px] font-semibold leading-relaxed ring-1', TONE_CLASS[a.tone])}>
          {a.stageNote}
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-[12px] font-bold text-brand-600">
          <Lightbulb className="h-3.5 w-3.5" />{' '}{t('symptoms.whatHelpsRightNow')}
        </div>
        {a.now && <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink">{a.now}</p>}
        <ul className="mt-1.5 space-y-1">
          {a.relief.map((r) => (
            <li key={r} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-soft">
              <Check className="mt-0.5 h-3.5 w-3.5 flex-none text-brand-500" />{say(r)}
            </li>
          ))}
        </ul>

        <div className="mt-3 text-[12px] font-bold text-ink-muted">{t('symptoms.possibleCauses')}</div>
        <ul className="mt-1.5 space-y-1">
          {a.causes.map((c) => (
            <li key={c} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-soft">
              <span className="mt-1.5 h-1 w-1 flex-none rounded-full bg-ink-faint" />{say(c)}
            </li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
}

function HandoverCard({ title, report }: { title: string; report: Handover }) {
  return (
    <div className={cn('rounded-2xl px-4 py-3 ring-1', TONE_CLASS[report.tone])}>
      <div className="flex items-center gap-2 text-sm font-bold">
        <Stethoscope className="h-4 w-4 flex-none" /> {title}: {report.headline}
      </div>
      <ul className="mt-2 space-y-1">
        {report.lines.map((l) => (
          <li key={l} className="flex gap-2 text-[12px] font-medium leading-relaxed opacity-90">
            <span className="mt-1.5 h-1 w-1 flex-none rounded-full bg-current" />{l}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SymptomModal({
  open, onClose, initial, onSave, person, child = null, initialChild = [], onSaveChild, onReadings,
}: Props) {
  const { t, lang } = useT();
  const say = useCauses(lang, open);
  const stage = person.stage;
  const [phase, setPhase] = useState<Phase>('log');
  /** each step starts at its top; the results opened halfway down, past the red card */
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { bodyRef.current?.scrollTo(0, 0); }, [phase]);
  const [list, setList] = useState<Symptom[]>(initial);
  const [review, setReview] = useState<Symptom[]>([]);
  const [draft, setDraft] = useState('');

  // the child's journal, kept apart from hers all the way down
  const [childList, setChildList] = useState<Symptom[]>(initialChild);
  const [childReview, setChildReview] = useState<Symptom[]>([]);
  const [childDraft, setChildDraft] = useState('');
  const hasChild = Boolean(child);
  const childName = child?.name || t('sym.yourChild');
  /** readings she wrote into the box: "my pressure is 170/110" */
  const [spoken, setSpoken] = useState<{ mother: Readings; child: Readings }>({ mother: {}, child: {} });
  /**
   * Which list the microphone is filling. Held in a ref as well as state
   * because the recogniser's callbacks are registered once and would
   * otherwise keep whichever value was current when the button was pressed.
   */
  const [voiceTarget, setVoiceTarget] = useState<'mother' | 'child'>('mother');
  const voiceTargetRef = useRef<'mother' | 'child'>('mother');
  const aimVoice = (t: 'mother' | 'child') => { voiceTargetRef.current = t; setVoiceTarget(t); };

  // voice
  const [listening, setListening] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recRef = useRef<any>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  /** null until asked: whether this server can transcribe audio itself */
  const [aiVoice, setAiVoice] = useState<boolean | null>(null);
  /** seconds the service can hear at once; recording stops there by itself */
  const maxVoice = useRef<number | null>(null);

  const SR = typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;
  const voiceSupported = Boolean(SR);

  /* open: carried-over symptoms get a "still there?" pass first */
  useEffect(() => {
    if (!open) return;
    const carried = initial.filter((s) => !s.confirmedToday);
    setReview(carried);
    setList(initial.filter((s) => s.confirmedToday));
    const carriedChild = initialChild.filter((s) => !s.confirmedToday);
    setChildReview(carriedChild);
    setChildList(initialChild.filter((s) => s.confirmedToday));
    setPhase(carried.length || carriedChild.length ? 'review' : 'log');
    setDraft(''); setChildDraft(''); setTranscript(''); setVoiceNote(null); setSeconds(0);
    setSpoken({ mother: {}, child: {} });
    aimVoice('mother');
  }, [open]);

  useEffect(() => {
    if (!listening) { setSeconds(0); return; }
    const id = setInterval(() => setSeconds((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [listening]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && open && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => () => { try { recRef.current?.stop(); } catch { /* noop */ } }, []);

  // ask once, when the sheet opens, whether the server can transcribe for us
  useEffect(() => {
    if (!open || aiVoice !== null) return;
    api.voiceCapability().then((c) => { maxVoice.current = c.maxSeconds; setAiVoice(c.available); }).catch(() => setAiVoice(false));
  }, [open, aiVoice]);

  /** Said twice, the stronger telling stands: "headache", then "the worst headache of my life". */
  const merge = (prev: Symptom[], incoming: Symptom[]) => {
    const out = [...prev];
    for (const s of incoming) {
      const at = out.findIndex((p) => p.name.toLowerCase() === s.name.toLowerCase());
      if (at < 0) out.push(s);
      else if (INTENSITIES.indexOf(s.intensity) > INTENSITIES.indexOf(out[at].intensity)) {
        out[at] = { ...out[at], intensity: s.intensity, daysPresent: Math.max(out[at].daysPresent, s.daysPresent) };
      }
    }
    return out;
  };
  const addSymptoms = (incoming: Symptom[]) => setList((prev) => merge(prev, incoming));
  const addChildSymptoms = (incoming: Symptom[]) => setChildList((prev) => merge(prev, incoming));

  /**
   * Read what was typed or said, and put it on the right list.
   *
   * Typed words used to go onto the list exactly as written, so "I am bleeding
   * a lot" was a symptom nobody had rules for. They now go through the same
   * reader as speech. Returns false when nothing was recognised.
   */
  const take = (raw: string, target: 'mother' | 'child', fromVoice: boolean): boolean => {
    const words = raw.trim();
    if (!words) return false;
    let who = target;
    let heard = hear(words, who, fromVoice);

    // "my baby has a fever" typed in her own box is about the baby
    const womb = stage === 'pregnant' && heard.read.matches.some((m) => m.sign.id === 'less_movement');
    if (who === 'mother' && heard.read.aboutChild && !womb) {
      const theirs = hear(words, 'child', fromVoice);
      if (theirs.symptoms.length && hasChild) { who = 'child'; heard = theirs; }
      else if (theirs.symptoms.length && (stage === 'new-mother' || stage === 'parent')) {
        const act = assessChild({ symptoms: theirs.symptoms }, lang).action;
        setVoiceNote(t('sym.noChild', { advice: `${act.label}${lang === 'bn' ? '।' : '.'} ${act.text}` }));
        return true;
      }
    }

    const { read, symptoms: found } = heard;
    const notes: string[] = [];
    const { systolic, diastolic, temp_c: temp } = read.readings;
    if (temp || (systolic && who === 'mother')) {
      setSpoken((s) => ({ ...s, [who]: { ...s[who], ...read.readings } }));
      notes.push(t('sym.reading', {
        value: [systolic && who === 'mother' && `${systolic}/${diastolic} mmHg`, temp && `${temp} °C`].filter(Boolean).join(', '),
      }));
    }
    if (found.length) {
      (who === 'child' ? addChildSymptoms : addSymptoms)(found);
      const names = found.map((s) => nameIn(s.name, lang, who)).join(', ');
      notes.unshift(who === 'child' && target === 'mother' ? t('sym.readChild', { name: childName, names }) : t('sym.read', { names }));
    } else if (read.denied.length) {
      notes.push(t('sym.denied'));
    }
    if (notes.length) setVoiceNote(notes.join(' '));
    return notes.length > 0;
  };

  /**
   * Ask for the microphone before trying to listen.
   *
   * SpeechRecognition does not prompt reliably: on a first visit it can fail
   * straight to `not-allowed`, which the interface then reported as "blocked"
   * to someone who had never been asked. getUserMedia always either prompts,
   * grants, or refuses, so the three cases can be told apart and named. The
   * track is stopped immediately — this is a permission check, not a
   * recording, and leaving it open lights the microphone indicator.
   */
  const ensureMic = async (): Promise<'granted' | 'denied' | 'no-device' | 'unsupported'> => {
    if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return 'granted';
    } catch (err: any) {
      if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') return 'no-device';
      return 'denied';
    }
  };

  const startVoice = () => {
    if (!voiceSupported) return;
    const rec = new SR();
    // her reading language, not always English — Bangla recognition is patchy
    // on many devices, which the error path below says rather than hides
    rec.lang = lang === 'bn' ? 'bn-BD' : 'en-US';
    rec.continuous = false; rec.interimResults = true;
    rec.onresult = (e: any) => {
      const text = Array.from(e.results).map((r: any) => r[0].transcript).join(' ');
      setTranscript(text);
      // one place decides which list this belongs to, for both voice routes
      if (e.results[e.results.length - 1].isFinal) applyTranscript(text);
    };
    rec.onerror = (e: any) => {
      setListening(false);
      setVoiceNote(e?.error === 'not-allowed'
        ? t('symptoms.microphonePermissionWasBlocked')
        : t('symptoms.voiceInputStoppedYou', { x: e?.error ?? t('symptoms.unknownError') }));
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setTranscript(''); setVoiceNote(null); setListening(true);
    rec.start();
  };

  const stopVoice = () => {
    try { recRef.current?.stop(); } catch { /* noop */ }
    try { mediaRef.current?.stop(); } catch { /* noop */ }
    setListening(false);
  };

  /**
   * Turn whatever came back — from either route — into symptoms.
   *
   * Which list it lands in depends on which microphone was pressed. The two
   * vocabularies differ enough that reading a parent's "he won't feed"
   * against the mother's lexicon would match nothing at all.
   */
  const applyTranscript = (text: string) => {
    setTranscript(text);
    const target = voiceTargetRef.current;
    if (!text.trim()) { setVoiceNote(t('symptoms.nothingWasPickedUp')); return; }
    if (take(text, target, true)) return;
    // speech is misheard often enough that she gets to correct it first
    (target === 'child' ? setChildDraft : setDraft)(text.trim());
    setVoiceNote(t('sym.unheard'));
  };

  /**
   * Record, then have the server transcribe it.
   *
   * Used when a transcription service is configured. It is the better route
   * for this product: it works in any browser rather than only Chrome and
   * Edge, and it understands Bangla, which the built-in recogniser mostly
   * does not on the devices these mothers actually use.
   */
  const startRecording = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setVoiceNote(t('symptoms.microphonePermissionWasBlocked2'));
      return;
    }

    chunksRef.current = [];
    const mr = new MediaRecorder(stream);
    mediaRef.current = mr;

    mr.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setListening(false);
      const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
      if (blob.size < 1200) { setVoiceNote(t('symptoms.thatWasTooShort')); return; }

      try {
        const dataUrl: string = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error(t('symptoms.couldNotReadThe')));
          fr.readAsDataURL(blob);
        });
        const { text } = await api.transcribeVoice(dataUrl);
        applyTranscript(text);
      } catch (err) {
        setVoiceNote(err instanceof Error ? savedName(t, err.message) : t('symptoms.thatCouldNotBe'));
      }
    };

    setTranscript(''); setVoiceNote(null); setListening(true);
    mr.start();
    if (maxVoice.current) {
      const full = window.setTimeout(() => { if (mr.state !== 'inactive') mr.stop(); }, maxVoice.current * 1000);
      mr.addEventListener('stop', () => window.clearTimeout(full));
    }
  };

  /**
   * One button, two routes.
   *
   * Permission is asked for explicitly first, so a first-time visitor gets the
   * browser's prompt instead of an immediate "blocked" — which is what used to
   * happen, and is why this looked broken when it was only unasked.
   */
  const beginVoice = async () => {
    setVoiceNote(null);

    const permission = await ensureMic();
    if (permission === 'unsupported') {
      setVoiceNote(t('symptoms.thisBrowserCannotUse'));
      return;
    }
    if (permission === 'no-device') {
      setVoiceNote(t('symptoms.noMicrophoneWasFound'));
      return;
    }
    if (permission === 'denied') {
      setVoiceNote(t('symptoms.microphonePermissionIsBlocked'));
      return;
    }

    if (aiVoice) { await startRecording(); return; }
    if (voiceSupported) { startVoice(); return; }
    setVoiceNote(t('symptoms.voiceIsNotAvailable'));
  };

  /** What the reader does not know is kept in her words, and never called safe. */
  const addTyped = (raw: string, target: 'mother' | 'child', clear: () => void) => {
    const name = raw.trim();
    if (!name) return;
    if (!take(name, target, false)) {
      (target === 'child' ? addChildSymptoms : addSymptoms)([{
        id: uid(), name: (name.charAt(0).toUpperCase() + name.slice(1)).slice(0, MAX_NAME), intensity: 'mid', daysPresent: 1, confirmedToday: true,
      }]);
      setVoiceNote(t('sym.unknown'));
    }
    clear();
  };
  const addDraft = () => addTyped(draft, 'mother', () => setDraft(''));
  const addChildDraft = () => addTyped(childDraft, 'child', () => setChildDraft(''));

  /* review answers */
  const stillThere = (s: Symptom) => {
    setList((p) => [...p, { ...s, daysPresent: s.daysPresent + 1, confirmedToday: true, loggedAt: undefined }]);
    setReview((p) => p.filter((r) => r.id !== s.id));
  };
  const resolved = (s: Symptom) => setReview((p) => p.filter((r) => r.id !== s.id));

  const childStillThere = (s: Symptom) => {
    setChildList((p) => [...p, { ...s, daysPresent: s.daysPresent + 1, confirmedToday: true, loggedAt: undefined }]);
    setChildReview((p) => p.filter((r) => r.id !== s.id));
  };
  const childResolved = (s: Symptom) => setChildReview((p) => p.filter((r) => r.id !== s.id));

  useEffect(() => {
    if (phase === 'review' && review.length === 0 && childReview.length === 0) setPhase('log');
  }, [review, childReview, phase]);

  /* judged as she types, on this phone, from everything on her record */
  const assessment = useMemo(() => {
    const { temp_c: temp, systolic, diastolic } = spoken.mother;
    return assessPerson({
      ...person,
      symptoms: list,
      vitals: {
        ...person.vitals,
        ...(systolic ? { systolic, diastolic, systolic_on: undefined, diastolic_on: undefined } : {}),
        ...(temp ? { temp_c: temp, temp_c_on: undefined } : {}),
      },
    }, lang);
  }, [person, list, spoken.mother, lang]);
  const childAssessment = useMemo(
    () => assessChild({ ageMonths: child?.ageMonths, symptoms: childList, log: { tempC: spoken.child.temp_c } }, lang),
    [child?.ageMonths, childList, spoken.child, lang],
  );
  const seenToday = atLeast(worst([assessment.urgency, childAssessment.urgency]), 'today');

  const save = () => {
    onSave(list);
    // only when the account has a child; otherwise there is nothing to write
    if (hasChild) onSaveChild?.(childList);
    if (Object.keys(spoken.mother).length || Object.keys(spoken.child).length) {
      onReadings?.(spoken);
      setSpoken({ mother: {}, child: {} });
    }
    // no pretend pause in front of "go to hospital now"
    if (seenToday) { setPhase('analysis'); return; }
    setPhase('thinking');
    setTimeout(() => setPhase('analysis'), 1200);
  };

  const advice = useMemo(() => buildAdvice(list, person, lang, t), [list, person, lang, t]);
  const report = useMemo(() => doctorReport(list, person), [list, person]);
  const childAdvice = useMemo(
    () => buildChildAdvice(childList, child?.ageMonths, lang, t), [childList, child?.ageMonths, lang, t],
  );
  const childReport = useMemo(
    () => childDoctorReport(childList, child?.ageMonths, child?.name),
    [childList, child?.ageMonths, child?.name],
  );

  const urgentCards = (
    <>
      <UrgentCare open level={assessment.urgency} action={assessment.action} findings={assessment.findings} />
      {hasChild && (
        <UrgentCare
          open about={t('urgent.about', { name: childName })}
          level={childAssessment.urgency} action={childAssessment.action} findings={childAssessment.findings}
        />
      )}
    </>
  );

  const setIntensity = (id: string, intensity: Intensity) =>
    setList((prev) => prev.map((s) => (s.id === id ? { ...s, intensity } : s)));
  const remove = (id: string) => setList((prev) => prev.filter((s) => s.id !== id));
  const setChildIntensity = (id: string, intensity: Intensity) =>
    setChildList((prev) => prev.map((s) => (s.id === id ? { ...s, intensity } : s)));
  const removeChild = (id: string) => setChildList((prev) => prev.filter((s) => s.id !== id));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          /* the wrapper owns the exit so the overlay always unmounts and never
             blocks clicks on the page behind it */
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.2 } }}
          transition={{ duration: 0.2 }}
        >
          {/* backdrop — blur ramps up with the fade so it never pops in */}
          <motion.div
            className="absolute inset-0 bg-ink/35"
            onClick={onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            layout
            role="dialog" aria-modal="true" aria-label={t('symptoms.logSymptoms')}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="glass-strong ring-gradient relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-4xl"
          >
            {/* header */}
            <div className="flex items-start justify-between gap-3 px-6 pt-6">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight text-ink">
                  {phase === 'review' ? t('symptoms.stillWithYou') : phase === 'analysis' ? t('symptoms.whatThisCouldBe') : t('symptoms.howAreYouFeeling')}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {phase === 'review' ? t('symptoms.confirmWhatYouLogged')
                    : phase === 'analysis' ? t('symptoms.possibleCausesAndWhat')
                    : hasChild
                      ? t('symptoms.speakOrTypeYours', { x: child?.name || t('symptoms.yourChild') })
                      : t('symptoms.speakOrTypeWell')}
                </p>
              </div>
              <button onClick={onClose} aria-label={t('symptoms.close')} className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition-colors hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={bodyRef} className="mt-5 flex-1 overflow-y-auto px-6 pb-2">
              {/* ---------- REVIEW ---------- */}
              {phase === 'review' && (
                <motion.div
                  key="review"
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-2.5"
                >
                  <AnimatePresence initial={false} mode="popLayout">
                  {review.map((s) => (
                    <motion.div key={s.id} layout
                      initial={{ opacity: 0, y: 8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -28, scale: 0.94, transition: { duration: 0.22 } }}
                      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                      className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                            {isUrgent(s, person) && <AlertTriangle className="h-3.5 w-3.5 flex-none text-rose-500" />}
                            {nameIn(s.name, lang)}
                          </div>
                          <div className="text-[11px] font-semibold text-ink-muted">
                            {t('symptoms.loggedDay', { daysPresent: s.daysPresent, x: s.daysPresent > 1 ? 's' : '', x2: savedName(t, INTENSITY_LABEL[s.intensity]) })}
                          </div>
                        </div>
                        <button onClick={() => resolved(s)} className="rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-xs font-bold text-ink-soft transition hover:text-ink">
                          {t('symptoms.itsGone')}
                        </button>
                        <button onClick={() => stillThere(s)} className="rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 px-3 py-2 text-xs font-bold text-white shadow-glow">
                          {t('symptoms.stillThere')}
                        </button>
                      </div>
                    </motion.div>
                  ))}
                  </AnimatePresence>

                  {/* the child's carried-over symptoms, asked the same way */}
                  {childReview.length > 0 && (
                    <div className="pt-1">
                      <div className="flex items-center gap-1.5 pb-2 text-xs font-bold uppercase tracking-wider text-ink-faint">
                        <Baby className="h-3.5 w-3.5" /> {child?.name || t('symptoms.yourChild2')}
                      </div>
                      <div className="space-y-2.5">
                        <AnimatePresence initial={false} mode="popLayout">
                          {childReview.map((s) => (
                            <motion.div key={s.id} layout
                              initial={{ opacity: 0, y: 8, scale: 0.97 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, x: -28, scale: 0.94, transition: { duration: 0.22 } }}
                              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                              className="rounded-2xl border border-white/60 bg-white/60 p-3.5">
                              <div className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                                    {childUrgent(s, child?.ageMonths) && <AlertTriangle className="h-3.5 w-3.5 flex-none text-rose-500" />}
                                    {nameIn(s.name, lang, 'child')}
                                  </div>
                                  <div className="text-[11px] font-semibold text-ink-muted">
                                    {t('symptoms.loggedDay', { daysPresent: s.daysPresent, x: s.daysPresent > 1 ? 's' : '', x2: savedName(t, INTENSITY_LABEL[s.intensity]) })}
                                  </div>
                                </div>
                                <button onClick={() => childResolved(s)} className="rounded-xl border border-white/70 bg-white/70 px-3 py-2 text-xs font-bold text-ink-soft transition hover:text-ink">
                                  {t('symptoms.itsGone')}
                                </button>
                                <button onClick={() => childStillThere(s)} className="rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 px-3 py-2 text-xs font-bold text-white shadow-glow">
                                  {t('symptoms.stillThere')}
                                </button>
                              </div>
                            </motion.div>
                          ))}
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {/* ---------- LOG ---------- */}
              {phase === 'log' && (
                <motion.div
                  key="log"
                  initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* the moment a danger sign is on the list, not after Save */}
                  {seenToday && <div className="mb-4 space-y-3">{urgentCards}</div>}

                  {/* AI voice */}
                  <div className="relative overflow-hidden rounded-3xl border border-white/60 bg-white/50 py-5">
                    <BeamsBackground intensity="medium" count={12} />
                    <div className="relative mx-auto flex w-full flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={listening ? stopVoice : () => { aimVoice('mother'); beginVoice(); }}
                        disabled={!voiceSupported && !aiVoice}
                        className={cn(
                          'group flex h-16 w-16 items-center justify-center rounded-2xl transition-colors',
                          listening ? 'bg-none' : 'hover:bg-brand-500/10',
                          !voiceSupported && !aiVoice && 'cursor-not-allowed opacity-40',
                        )}
                      >
                        {listening ? (
                          <div className="h-6 w-6 animate-spin cursor-pointer rounded-sm bg-gradient-to-br from-brand-500 to-brand-700" style={{ animationDuration: '3s' }} />
                        ) : (
                          <Mic className="h-6 w-6 text-ink/80" />
                        )}
                      </button>

                      <span className={cn('font-mono text-sm transition-opacity duration-300', listening ? 'text-ink/70' : 'text-ink/30')}>
                        {fmtTime(seconds)}
                      </span>

                      <div className="flex h-4 w-64 items-center justify-center gap-0.5">
                        {[...Array(48)].map((_, i) => (
                          <div
                            key={i}
                            className={cn('w-0.5 rounded-full transition-all duration-300',
                              listening ? 'animate-pulse bg-brand-600/60' : 'h-1 bg-ink/10')}
                            style={listening ? { height: `${20 + ((i * 37) % 80)}%`, animationDelay: `${i * 0.05}s` } : undefined}
                          />
                        ))}
                      </div>

                      <p className="h-4 text-xs font-semibold text-ink/70">
                        {listening
                          ? t('symptoms.listening', { x: voiceTarget === 'child' ? t('symptoms.about', { x: child?.name || t('symptoms.yourChild') }) : t('symptoms.aboutYou') })
                          : voiceSupported || aiVoice ? t('symptoms.clickToSpeak') : t('symptoms.voiceNotSupportedHere')}
                      </p>
                    </div>

                    {(transcript || voiceNote) && (
                      <div className="relative mt-3 space-y-2 px-5">
                        {transcript && <div className="rounded-2xl bg-white/70 px-3.5 py-2.5 text-sm italic text-ink-soft">“{transcript}”</div>}
                        {voiceNote && <div className="rounded-2xl bg-brand-500/10 px-3.5 py-2 text-xs font-semibold text-brand-700 ring-1 ring-brand-500/20">{voiceNote}</div>}
                      </div>
                    )}
                    {!transcript && !voiceNote && (voiceSupported || aiVoice) && (
                      <p className="relative mt-2 px-5 text-center text-[11px] text-ink-faint">
                        {voiceTarget === 'child'
                          ? t('symptoms.tryFor', { x: t('symptoms.tryExample', { name: child?.name || t('common.she') }) })
                          : t('symptoms.tryIHaveA')}
                      </p>
                    )}
                  </div>

                  {/* quick add */}
                  <div className="mt-5">
                    <div className="text-xs font-bold uppercase tracking-wider text-ink-faint">{t('symptoms.quickAdd')}</div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {COMMON_SYMPTOMS.map((s) => {
                        const active = list.some((l) => l.name === s);
                        return (
                          <button key={s}
                            onClick={() => (active ? setList((p) => p.filter((l) => l.name !== s)) : addSymptoms([{ id: uid(), name: s, intensity: 'mid', daysPresent: 1, confirmedToday: true }]))}
                            className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                              active ? 'border-brand-500/40 bg-brand-500/15 text-brand-700' : 'border-white/60 bg-white/60 text-ink-soft hover:bg-white')}>
                            {active && <Check className="mr-1 inline h-3 w-3" />}{nameIn(s, lang)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* list */}
                  <div className="mt-5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-ink-faint">{t('symptoms.yourList')}</div>
                      <span className="text-xs font-semibold text-ink-muted">{t('symptoms.logged', { n: list.length })}</span>
                    </div>

                    <div className="mt-2.5 space-y-2">
                      <AnimatePresence initial={false}>
                        {list.map((s) => (
                          <motion.div key={s.id} layout
                            initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, x: -20, scale: 0.95 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                            className="rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                                  {isUrgent(s, person) && <AlertTriangle className="h-3.5 w-3.5 flex-none text-rose-500" />}
                                  <span className="truncate">{nameIn(s.name, lang)}</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                                  {s.daysPresent > 1 && <span className="text-amber-600">{t('symptoms.day', { daysPresent: s.daysPresent })}</span>}
                                  {s.fromVoice && <span className="text-brand-600">{t('symptoms.fromVoice')}</span>}
                                </div>
                              </div>
                              <button onClick={() => remove(s.id)} aria-label={t('symptoms.remove', { name: s.name })}
                                className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition-colors hover:bg-rose-500/10 hover:text-rose-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-2 flex gap-1">
                              {INTENSITIES.map((iv) => (
                                <button key={iv} onClick={() => setIntensity(s.id, iv)}
                                  className={cn('flex-1 rounded-lg px-2 py-1 text-[10px] font-bold ring-1 transition',
                                    s.intensity === iv ? INTENSITY_CLASS[iv] : 'bg-white/50 text-ink-faint ring-transparent hover:text-ink-soft')}>
                                  {savedName(t, INTENSITY_LABEL[iv])}
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>

                      {list.length === 0 && (
                        <div className="rounded-2xl border border-dashed border-ink/15 px-3 py-6 text-center text-xs font-medium text-ink-faint">
                          {t('symptoms.nothingLoggedYetSpeak')}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex gap-2">
                      <input value={draft} onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addDraft()}
                        placeholder={t('symptoms.writeASymptom')}
                        className="h-11 flex-1 rounded-2xl border border-white/60 bg-white/70 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20" />
                      <button onClick={addDraft} disabled={!draft.trim()} aria-label={t('symptoms.addSymptomToList')}
                        className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow transition disabled:opacity-40">
                        <Plus className="h-5 w-5" />
                      </button>
                    </div>
                  </div>

                  {/* ---------- the child's symptoms ---------- */}
                  {hasChild && (
                    <div className="mt-6 rounded-3xl border border-brand-500/20 bg-brand-500/[0.04] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-700">
                          <Baby className="h-3.5 w-3.5" />{' '}{t('symptoms.sSymptoms', { x: child?.name || t('symptoms.yourChild2') })}
                        </div>
                        <button
                          type="button"
                          onClick={listening ? stopVoice : () => { aimVoice('child'); beginVoice(); }}
                          disabled={!voiceSupported && !aiVoice}
                          aria-label={t('symptoms.speakSSymptoms', { x: child?.name || t('symptoms.yourChild') })}
                          className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition',
                            listening && voiceTarget === 'child'
                              ? 'bg-brand-600 text-white'
                              : 'bg-white/70 text-ink-soft hover:text-ink',
                            !voiceSupported && !aiVoice && 'cursor-not-allowed opacity-40')}>
                          <Mic className="h-3.5 w-3.5" />
                          {listening && voiceTarget === 'child' ? t('symptoms.listening2') : t('symptoms.speak')}
                        </button>
                      </div>

                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                        {t('symptoms.loggedAgainstNotYou', { x: child?.name || t('symptoms.yourChild') })}
                      </p>

                      {/* quick add */}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {CHILD_COMMON_SYMPTOMS.map((c) => {
                          const active = childList.some((l) => l.name === c);
                          return (
                            <button key={c}
                              onClick={() => (active
                                ? setChildList((prev) => prev.filter((l) => l.name !== c))
                                : addChildSymptoms([{ id: uid(), name: c, intensity: 'mid', daysPresent: 1, confirmedToday: true }]))}
                              className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                                active ? 'border-brand-500/40 bg-brand-500/15 text-brand-700' : 'border-white/60 bg-white/70 text-ink-soft hover:bg-white')}>
                              {active && <Check className="mr-1 inline h-3 w-3" />}{nameIn(c, lang, 'child')}
                            </button>
                          );
                        })}
                      </div>

                      {/* list */}
                      <div className="mt-3 space-y-2">
                        <AnimatePresence initial={false}>
                          {childList.map((s) => (
                            <motion.div key={s.id} layout
                              initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, x: -20, scale: 0.95 }}
                              transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                              className="rounded-2xl border border-white/60 bg-white/70 px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                                    {childUrgent(s, child?.ageMonths) && <AlertTriangle className="h-3.5 w-3.5 flex-none text-rose-500" />}
                                    <span className="truncate">{nameIn(s.name, lang, 'child')}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide">
                                    {s.daysPresent > 1 && <span className="text-amber-600">{t('symptoms.day', { daysPresent: s.daysPresent })}</span>}
                                    {s.fromVoice && <span className="text-brand-600">{t('symptoms.fromVoice')}</span>}
                                  </div>
                                </div>
                                <button onClick={() => removeChild(s.id)} aria-label={t('symptoms.remove', { name: s.name })}
                                  className="grid h-7 w-7 flex-none place-items-center rounded-lg text-ink-faint transition-colors hover:bg-rose-500/10 hover:text-rose-600">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="mt-2 flex gap-1">
                                {INTENSITIES.map((iv) => (
                                  <button key={iv} onClick={() => setChildIntensity(s.id, iv)}
                                    className={cn('flex-1 rounded-lg px-2 py-1 text-[10px] font-bold ring-1 transition',
                                      s.intensity === iv ? INTENSITY_CLASS[iv] : 'bg-white/60 text-ink-faint ring-transparent hover:text-ink-soft')}>
                                    {savedName(t, INTENSITY_LABEL[iv])}
                                  </button>
                                ))}
                              </div>
                            </motion.div>
                          ))}
                        </AnimatePresence>

                        {childList.length === 0 && (
                          <div className="rounded-2xl border border-dashed border-ink/15 px-3 py-5 text-center text-xs font-medium text-ink-faint">
                            {t('symptoms.nothingLoggedForToday', { x: child?.name || t('symptoms.yourChild') })}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex gap-2">
                        <input value={childDraft} onChange={(e) => setChildDraft(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && addChildDraft()}
                          placeholder={t('symptoms.writeASymptomFor', { x: child?.name || t('symptoms.yourChild') })}
                          className="h-11 flex-1 rounded-2xl border border-white/60 bg-white/80 px-4 text-sm font-medium text-ink outline-none transition placeholder:text-ink-faint focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20" />
                        <button onClick={addChildDraft} disabled={!childDraft.trim()} aria-label={t('symptoms.addSymptomForYour')}
                          className="grid h-11 w-11 flex-none place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow transition disabled:opacity-40">
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="mt-4 text-[11px] leading-relaxed text-ink-faint">
                    {t('symptoms.thisLogHelpsYou')}
                  </p>
                </motion.div>
              )}

              {/* ---------- THINKING ---------- */}
              {phase === 'thinking' && (
                <motion.div
                  key="thinking"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                  className="py-10"
                >
                  <AITextLoading texts={[t('symptoms.readingYourSymptoms'), t('symptoms.checkingHowLongTheyve'), t('symptoms.matchingLikelyCauses'), t('symptoms.preparingReliefSteps')]} />
                  <div className="mx-auto mt-2 flex max-w-xs flex-col gap-2">
                    {[0, 1, 2].map((i) => (
                      <motion.div key={i} className="h-2.5 rounded-full bg-ink/[0.06]"
                        initial={{ opacity: 0.3 }} animate={{ opacity: [0.3, 0.8, 0.3] }}
                        transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.2 }} />
                    ))}
                  </div>
                </motion.div>
              )}

              {/* ---------- ANALYSIS ---------- */}
              {phase === 'analysis' && (
                <motion.div
                  key="analysis"
                  initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3"
                >
                  {urgentCards}

                  {advice.length === 0 && childAdvice.length === 0 && !seenToday && (
                    <div className={cn('rounded-2xl px-4 py-3 text-sm font-semibold ring-1', TONE_CLASS.info)}>
                      {t('symptoms.noSymptomsLoggedToday')}
                    </div>
                  )}

                  {advice.length > 0 && hasChild && (
                    <div className="text-xs font-bold uppercase tracking-wider text-ink-faint">{t('symptoms.you')}</div>
                  )}

                  {advice.map((a) => <AdviceCard key={a.name} a={a} say={say} />)}

                  {/* the child's, read against their age */}
                  {childAdvice.length > 0 && (
                    <>
                      <div className="flex items-center gap-1.5 pt-2 text-xs font-bold uppercase tracking-wider text-ink-faint">
                        <Baby className="h-3.5 w-3.5" /> {child?.name || t('symptoms.yourChild2')}
                        {child ? t('symptoms.month', { ageMonths: child.ageMonths, x: child.ageMonths === 1 ? '' : 's' }) : ''}
                      </div>
                      {childAdvice.map((a) => <AdviceCard key={`c-${a.name}`} a={a} say={say} />)}
                      <HandoverCard title={t('symptoms.forSClinic', { x: child?.name || t('symptoms.yourChild') })} report={childReport} />
                    </>
                  )}

                  {/* doctor report */}
                  {advice.length > 0 && <HandoverCard title={t('symptoms.forYourCareTeam')} report={report} />}

                  <p className="pt-1 text-[11px] leading-relaxed text-ink-faint">
                    {childAdvice.length > 0 && advice.length === 0
                      ? t('symptoms.generalGuidanceAboutBased', { x: child?.name || t('symptoms.yourChild') })
                      : childAdvice.length > 0
                        ? t('symptoms.generalGuidanceForYou')
                        /* "pregnancy guidance" was the closing line for every
                           stage, including a woman planning one */
                        : stage === 'pregnant'
                          ? t('symptoms.generalPregnancyGuidanceBased')
                          : t('symptoms.generalGuidanceBasedOn')}{' '}
                    {t('symptoms.ifSomethingFeelsWrong')}
                  </p>
                </motion.div>
              )}
            </div>

            {/* footer */}
            <div className="flex items-center justify-between gap-2 border-t border-white/50 px-6 py-4">
              {phase === 'analysis' ? (
                <>
                  <LiquidButton variant="ghost" onClick={() => setPhase('log')} icon={<ChevronLeft className="h-4 w-4" />}>{t('symptoms.editList')}</LiquidButton>
                  <LiquidButton onClick={onClose} iconRight={<ArrowRight className="h-[18px] w-[18px]" />}>{t('symptoms.done')}</LiquidButton>
                </>
              ) : phase === 'thinking' ? (
                <span className="w-full text-center text-xs font-semibold text-ink-faint">{t('symptoms.analysingYourEntry')}</span>
              ) : phase === 'review' ? (
                <>
                  <LiquidButton variant="ghost" onClick={onClose}>{t('symptoms.cancel')}</LiquidButton>
                  <LiquidButton variant="glass" onClick={() => { setReview([]); setPhase('log'); }}>{t('symptoms.skipReview')}</LiquidButton>
                </>
              ) : (
                <>
                  <LiquidButton variant="ghost" onClick={onClose}>{t('symptoms.cancel')}</LiquidButton>
                  <LiquidButton onClick={save} icon={<Check className="h-[18px] w-[18px]" />}>
                    {t('symptoms.save', { x: list.length + childList.length ? `(${list.length + childList.length})` : '' })}
                  </LiquidButton>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
