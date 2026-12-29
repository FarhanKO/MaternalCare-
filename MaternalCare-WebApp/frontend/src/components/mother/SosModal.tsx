import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ambulance, BellRing, Check, Clock, Crosshair, Download, MapPin, Pencil, Phone, Plus,
  ShieldCheck, Smartphone, TriangleAlert, UserPlus, X,
} from 'lucide-react';
import { GuardianCard } from '@/components/mother/GuardianCard';
import { callersChanged } from '@/lib/callers';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api';
import { askForLocation, followLocation, locate, type Located, type LocationNote } from '@/lib/location';
import { isNative } from '@/lib/native';
import { audioSupported, confirmTone, stopAlarm, tick as tickSound } from '@/lib/alarm';
import {
  apiOrigin, CHANNEL_META, COUNTDOWN_SECONDS, DEFAULT_EMERGENCY, formatCoords,
  mapLink,
  RELATIONS, sinceLabel,
  type Guardian, type SosAlert,
} from '@/data/sos';
import { useT } from '@/i18n';
import { savedName, type TFn, type TKey } from '@/i18n/translate';

type Phase = 'ready' | 'counting' | 'sending' | 'sent' | 'guardians';

interface Props {
  open: boolean;
  onClose: () => void;
  /** so the header badge can follow the live alert */
  onAlertChange?: (alert: SosAlert | null) => void;
}

/** A doctor is on the list only with a subscription. */
const Who = ({ t }: { t: TFn }) => <>{t('sos.yourGuardiansAndYour')}{' '}<em>{t('sos.subscription')}</em></>;

/** Set expectations before she presses it, not during. */
const STEPS: { icon: typeof Clock; text: TKey }[] = [
  { icon: Clock, text: 'sos.secondsCountDownCancel' },
  { icon: Crosshair, text: 'sos.yourLocationIsFound' },
  { icon: BellRing, text: 'sos.areAlertedAtOnce' },
  { icon: ShieldCheck, text: 'sos.youCanMarkYourself' },
];

const LOCATION_COPY: Record<LocationNote, TKey> = {
  denied: isNative
    ? 'sos.locationIsNotAllowed'
    : 'sos.locationIsBlockedFor',
  timeout: 'sos.stillLookingForYour',
  unavailable: isNative
    ? 'sos.locationIsOffOn'
    : 'sos.thisDeviceIsNot',
};

/* ------------------------------------------------------------- countdown */

function CountdownRing({ left, total }: { left: number; total: number }) {
  const { t } = useT();
  const R = 78;
  const circumference = 2 * Math.PI * R;
  const progress = left / total;

  return (
    <div className="relative grid place-items-center">
      <svg viewBox="0 0 180 180" className="h-44 w-44 -rotate-90">
        <circle cx="90" cy="90" r={R} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="9" />
        <circle
          cx="90" cy="90" r={R} fill="none" stroke="white" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          style={{ transition: 'stroke-dashoffset 1s linear' }}
        />
      </svg>
      <div className="absolute text-center">
        <motion.div
          key={left}
          initial={{ scale: 1.35, opacity: 0.4 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="text-6xl font-extrabold leading-none text-white tabular-nums"
        >
          {left}
        </motion.div>
        <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-white/80">
          {t('sos.sendingIn')}
        </div>
      </div>
    </div>
  );
}

/* ================================= modal ================================= */

export function SosModal({ open, onClose, onAlertChange }: Props) {
  const { t } = useT();
  const [phase, setPhase] = useState<Phase>('ready');
  const [left, setLeft] = useState(COUNTDOWN_SECONDS);
  const [alert, setAlert] = useState<SosAlert | null>(null);
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [relation, setRelation] = useState(RELATIONS[0]);
  const [phone, setPhone] = useState('');

  /**
   * The address a guardian's phone can actually reach. apiOrigin() is
   * whatever this client used, which on the development machine is
   * localhost — an address that means "this phone" once the link is opened
   * on one. The server is the only thing that knows its LAN addresses, so
   * it is asked.
   */
  const API_ORIGIN = apiOrigin();
  const [lanOrigin, setLanOrigin] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.getNetwork()
      .then((n) => { if (!cancelled) setLanOrigin(n.origins[0] ?? null); })
      .catch(() => { /* fall back to API_ORIGIN below */ });
    return () => { cancelled = true; };
  }, []);
  /** localhost is fine in this tab and useless in the link */
  const reachable = /localhost|127\.0\.0\.1/.test(API_ORIGIN) && lanOrigin
    ? lanOrigin
    : API_ORIGIN;
  const [emergencyNumber, setEmergencyNumber] = useState(DEFAULT_EMERGENCY);
  const [editingNumber, setEditingNumber] = useState(false);
  const [numberDraft, setNumberDraft] = useState(DEFAULT_EMERGENCY);

  const tick = useRef<number | null>(null);
  const remaining = useRef(COUNTDOWN_SECONDS);
  const locating = useRef<Promise<Located> | null>(null);
  /** why there is no location, asked before anything is at stake */
  const [noPlace, setNoPlace] = useState<LocationNote | null>(null);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api.getSosState();
      setGuardians(s.contacts);
      setEmergencyNumber(s.emergencyNumber);
      if (s.active) {
        setAlert(s.active);
        setPhase('sent');
        onAlertChange?.(s.active);
      }
    } catch {
      setError(t('sos.cannotReachTheServer'));
    }
    // onAlertChange is a fresh closure each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (open) load(); }, [open, load]);
  /*
   * The first fix ever asked for brings up the permission sheet, and in the app
   * the phone's own location switch, and an emergency is the wrong moment for
   * either. So both are asked for when this screen opens, while nothing is at
   * stake. If the answer was no, the screen says so and offers it again.
   */
  useEffect(() => {
    if (!open) return undefined;
    let gone = false;
    void locate().then((w) => { if (!gone) setNoPlace(w.locationNote ?? null); });
    return () => { gone = true; };
  }, [open]);

  /*
   * While an alert is open her place is kept up to date, and one that went out
   * without a location gets it the moment there is one. Closing this screen
   * does not stop it; "I'm safe now" does.
   */
  const live = alert?.status === 'active' ? alert.id : null;
  useEffect(() => {
    if (!live) return undefined;
    return followLocation(async (fix) => {
      const now = await api.moveSos(live, fix);
      if (now) setAlert((a) => (a?.id === now.id && a.status === 'active' ? now : a));
      return Boolean(now);
    });
  }, [live]);

  const turnOnLocation = async () => {
    setAsking(true);
    const where = await askForLocation();
    setNoPlace(where.locationNote ?? null);
    setAsking(false);
  };

  const clearTick = () => {
    if (tick.current !== null) { window.clearInterval(tick.current); tick.current = null; }
  };

  // never leave the alarm running when the modal goes away
  useEffect(() => () => { clearTick(); stopAlarm(); }, []);
  useEffect(() => { if (!open) { clearTick(); stopAlarm(); } }, [open]);

  const send = useCallback(async () => {
    clearTick();
    setPhase('sending');
    try {
      // the fix was requested when the countdown started, so it is usually ready
      const where = await (locating.current ?? locate());
      const raised = await api.raiseSos(where);
      setAlert(raised);
      onAlertChange?.(raised);
      setPhase('sent');
      stopAlarm();
      confirmTone();
    } catch (e) {
      stopAlarm();
      setPhase('ready');
      setError((e as Error).message ? savedName(t, (e as Error).message) : t('sos.theAlertCouldNot'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const arm = () => {
    setError('');
    setLeft(COUNTDOWN_SECONDS);
    setPhase('counting');
    locating.current = locate();       // fetch the fix while she can still cancel

    // The count lives in a ref, and every side effect happens in the interval
    // body. A state updater must stay pure: StrictMode double-invokes it, which
    // played two ticks a second and would have fired send() twice.
    remaining.current = COUNTDOWN_SECONDS;
    let beat = 0;
    tickSound(beat);

    clearTick();
    tick.current = window.setInterval(() => {
      remaining.current -= 1;
      if (remaining.current <= 0) {
        setLeft(0);
        void send();
        return;
      }
      beat += 1;
      tickSound(beat);            // one per second, in step with the digit
      setLeft(remaining.current);
    }, 1000);
  };

  const abort = () => {
    clearTick();
    stopAlarm();
    setPhase('ready');
    setLeft(COUNTDOWN_SECONDS);
  };

  const standDown = async () => {
    if (!alert) return;
    try {
      const closed = await api.closeSos(alert.id, 'safe');
      setAlert(closed);
      onAlertChange?.(null);
      setPhase('ready');
    } catch (e) {
      setError(savedName(t, (e as Error).message));
    }
  };

  const saveNumber = async () => {
    setError('');
    try {
      setEmergencyNumber(await api.setEmergencyNumber(numberDraft));
      setEditingNumber(false);
      callersChanged();
    } catch (e) {
      setError(savedName(t, (e as Error).message));
    }
  };

  const cancelNumber = () => {
    setNumberDraft(emergencyNumber);
    setEditingNumber(false);
    setError('');
  };

  const addGuardian = async () => {
    if (!name.trim()) return;
    try {
      // await outside the updater — the callback itself is not async
      const saved = await api.addGuardian({ name, relation, phone });
      setGuardians((g) => [...g, saved]);
      setName(''); setPhone('');
      callersChanged();
    } catch (e) {
      setError(savedName(t, (e as Error).message));
    }
  };

  const removeGuardian = async (id: string) => {
    setGuardians((g) => g.filter((x) => x.id !== id));
    try { await api.removeGuardian(id); callersChanged(); } catch { load(); }
  };

  const danger = phase === 'counting' || phase === 'sending';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[140] flex items-center justify-center p-4"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.22 } }}
        >
          <motion.div
            className={cn('absolute inset-0', danger ? 'bg-rose-950/55' : 'bg-ink/45')}
            onClick={danger ? undefined : onClose}
            initial={{ opacity: 0, backdropFilter: 'blur(0px)', WebkitBackdropFilter: 'blur(0px)' }}
            animate={{ opacity: 1, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          />

          <motion.div
            role="dialog" aria-modal="true" aria-label={t('sos.emergencySos')}
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className={cn(
              'relative flex max-h-[96%] w-full max-w-lg flex-col overflow-hidden rounded-4xl shadow-float',
              danger ? 'ring-1 ring-white/20' : 'glass-strong ring-gradient',
            )}
            style={danger
              ? { background: 'linear-gradient(150deg, #e11d48 0%, #be123c 55%, #9f1239 100%)' }
              : undefined}
          >
            {/* ------------------------------------------------ COUNTDOWN */}
            {danger ? (
              <div className="flex flex-col items-center px-6 py-8 text-center">
                <motion.div
                  animate={{ opacity: [1, 0.55, 1] }}
                  transition={{ duration: 1, repeat: Infinity }}
                  className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-white"
                >
                  <TriangleAlert className="h-3.5 w-3.5" />{' '}{t('sos.emergency')}
                </motion.div>

                <div className="mt-6">
                  {phase === 'counting'
                    ? <CountdownRing left={left} total={COUNTDOWN_SECONDS} />
                    : (
                      <div className="grid h-44 w-44 place-items-center">
                        <div className="text-center text-white">
                          <BellRing className="mx-auto h-12 w-12 animate-pulse" />
                          <div className="mt-3 text-sm font-bold">{t('sos.alertingEveryone')}</div>
                        </div>
                      </div>
                    )}
                </div>

                <p className="mt-5 max-w-xs text-[13px] font-semibold leading-relaxed text-white/90">
                  <Who t={t} />{' '}{t('sos.willBeAlertedWith')}
                </p>

                {phase === 'counting' && (
                  <button
                    onClick={abort}
                    className="mt-6 w-full max-w-xs rounded-3xl bg-white py-4 text-base font-extrabold text-rose-700 shadow-lg transition hover:bg-white/90"
                  >
                    {t('sos.cancelImFine')}
                  </button>
                )}

                <div className="mt-4 flex items-center gap-1.5 text-[11px] font-semibold text-white/70">
                  <Crosshair className="h-3.5 w-3.5" />{' '}{t('sos.findingYourLocation')}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 px-6 pt-6">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight text-ink">
                      {phase === 'sent' ? t('sos.helpIsOnThe')
                        : phase === 'guardians' ? t('sos.yourGuardians')
                        : t('sos.emergencySos')}
                    </h2>
                    {phase !== 'ready' && (
                      <p className="mt-1 text-sm text-ink-muted">
                        {phase === 'sent'
                          ? alert?.location ? t('sos.everyoneBelowHasYour') : t('sos.everyoneBelowWasTold')
                          : t('sos.theyAreAlertedThe')}
                      </p>
                    )}
                  </div>
                  <button onClick={onClose} aria-label={t('sos.close')}
                    className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-white/70 text-ink-soft transition hover:text-ink">
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 flex-1 overflow-y-auto px-6 pb-2">
                  {error && (
                    <div className="mb-3 rounded-2xl bg-rose-500/12 px-3 py-2.5 text-[12px] font-bold text-rose-700 ring-1 ring-rose-500/25">
                      {error}
                    </div>
                  )}

                  {/* ------------------------------------------- SENT */}
                  {phase === 'sent' && alert && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5 rounded-3xl bg-emerald-500/12 px-4 py-3 ring-1 ring-emerald-500/25">
                        <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-emerald-600 text-white">
                          <Check className="h-5 w-5" strokeWidth={3} />
                        </span>
                        <div>
                          <div className="text-[13px] font-extrabold text-emerald-900">
                            {t('sos.alertRaised', { triggeredAt: sinceLabel(alert.triggeredAt, t) })}
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-800/80">
                            {t('sos.ofReachedRightNow', { reached: alert.reached, n: alert.notifications.length })}
                          </div>
                        </div>
                      </div>

                      {/* where she is */}
                      <div className="rounded-3xl border border-white/60 bg-white/60 p-3.5">
                        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                          <MapPin className="h-3.5 w-3.5" />{' '}{t('sos.yourLocation')}
                        </div>
                        {alert.location ? (
                          <>
                            <div className="mt-1 font-mono text-[13px] font-bold text-ink">
                              {formatCoords(alert.location)}
                            </div>
                            {alert.location.accuracy && (
                              <div className="text-[11px] font-semibold text-ink-muted">
                                {t('sos.accurateToAboutM', { accuracy: Math.round(alert.location.accuracy) })}
                              </div>
                            )}
                            <a
                              href={mapLink(alert.location)}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-[12px] font-bold text-white transition hover:bg-brand-600"
                            >
                              <MapPin className="h-3.5 w-3.5" />{' '}{t('sos.openInMaps')}
                            </a>
                          </>
                        ) : (
                          <>
                            <p className="mt-1 text-[12px] font-semibold leading-relaxed text-amber-700">
                              {t(LOCATION_COPY[noPlace ?? (alert.locationNote as LocationNote | undefined) ?? 'timeout'] ?? LOCATION_COPY.timeout)}
                            </p>
                            <button onClick={() => void turnOnLocation()} disabled={asking}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-[12px] font-bold text-white transition hover:bg-brand-600 disabled:opacity-60">
                              <Crosshair className="h-3.5 w-3.5" /> {asking ? t('sos.asking') : t('sos.turnOnLocation')}
                            </button>
                          </>
                        )}
                      </div>

                      {/* who was told, and honestly whether it landed */}
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                          {t('sos.whoWasAlerted')}
                        </div>
                        <div className="mt-2 space-y-1.5">
                          {alert.notifications.map((n) => (
                            <div key={n.id}
                              className="flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/60 px-3 py-2">
                              <span className={cn('grid h-8 w-8 flex-none place-items-center rounded-xl',
                                n.state === 'alerted'
                                  ? 'bg-emerald-500/15 text-emerald-700'
                                  : 'bg-amber-500/15 text-amber-700')}>
                                {n.state === 'alerted'
                                  ? <BellRing className="h-4 w-4" />
                                  : <Clock className="h-4 w-4" />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[12.5px] font-bold text-ink">
                                  {n.recipient}
                                  {n.relation && (
                                    <span className="ml-1 font-semibold text-ink-faint">· {savedName(t, n.relation)}</span>
                                  )}
                                </div>
                                <div className="text-[10px] font-semibold text-ink-muted">
                                  {savedName(t, CHANNEL_META[n.channel].label)} — {n.detail ?? t(CHANNEL_META[n.channel].note)}
                                </div>
                              </div>
                              <span className={cn('flex-none rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                                n.state === 'alerted'
                                  ? 'bg-emerald-500/15 text-emerald-700'
                                  : 'bg-amber-500/15 text-amber-700')}>
                                {n.state === 'alerted' ? t('sos.alerted') : t('sos.queued')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/*
                        A "Nearest hospitals" list stood here, fed from a table
                        of four named institutions with placeholder numbers.
                        Removed with the table: this service is online, it has
                        no affiliation with any of them, and it cannot know
                        which door is open tonight. On this screen a wrong
                        number is not a small inaccuracy — it is the minutes
                        she had. What is left is the national number and the
                        people she chose herself.
                      */}

                      <a
                        href={`tel:${emergencyNumber}`}
                        className="flex items-center justify-center gap-2 rounded-3xl bg-gradient-to-br from-rose-500 to-rose-600 py-3.5 text-sm font-extrabold text-white shadow-[0_10px_30px_-8px_rgba(225,29,72,0.5)]"
                      >
                        <Phone className="h-[18px] w-[18px]" />{' '}{t('sos.call2', { emergencyNumber })}
                      </a>
                    </div>
                  )}

                  {/* -------------------------------------- GUARDIANS */}
                  {phase === 'guardians' && (
                    <div className="space-y-2">
                      {guardians.map((g) => (
                        <GuardianCard key={g.id} guardian={g} origin={reachable} onList={setGuardians} onRemove={() => void removeGuardian(g.id)} />
                      ))}

                      {guardians.length === 0 && (
                        <div className="rounded-2xl border border-dashed border-ink/15 px-3 py-5 text-center text-[11px] font-semibold text-ink-muted">
                          {t('sos.noGuardiansYetAdd')}
                        </div>
                      )}

                      <div className="rounded-3xl border border-white/60 bg-white/50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                          {t('sos.addAGuardian')}
                        </div>
                        <input
                          value={name} onChange={(e) => setName(e.target.value)}
                          placeholder={t('sos.theirName')} aria-label={t('sos.guardianName')}
                          className="mt-1.5 h-10 w-full rounded-2xl border border-white/60 bg-white/80 px-3.5 text-[12px] font-medium text-ink outline-none focus:border-rose-400"
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {RELATIONS.map((r) => (
                            <button key={r} onClick={() => setRelation(r)}
                              className={cn('rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                                relation === r ? 'border-rose-500/40 bg-rose-500/15 text-rose-700'
                                  : 'border-white/60 bg-white/70 text-ink-soft hover:bg-white')}>
                              {savedName(t, r)}
                            </button>
                          ))}
                        </div>
                        <input
                          value={phone} onChange={(e) => setPhone(e.target.value)}
                          placeholder={t('sos.phoneNumber')} aria-label={t('sos.guardianPhone')} inputMode="tel"
                          className="mt-1.5 h-10 w-full rounded-2xl border border-white/60 bg-white/80 px-3.5 text-[12px] font-medium text-ink outline-none focus:border-rose-400"
                        />
                        <button
                          onClick={addGuardian}
                          disabled={!name.trim()}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-rose-600 py-2.5 text-[12px] font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />{' '}{t('sos.addGuardian')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ------------------------------------------ READY */}
                  {phase === 'ready' && (
                    <div className="space-y-3">
                      <button
                        onClick={arm}
                        className="group relative flex w-full flex-col items-center gap-2 overflow-hidden rounded-4xl bg-gradient-to-br from-rose-500 to-rose-700 px-6 py-7 text-white shadow-[0_18px_40px_-12px_rgba(225,29,72,0.6)] transition hover:brightness-105"
                      >
                        <span className="relative grid h-16 w-16 place-items-center rounded-full bg-white/20">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/30" />
                          <TriangleAlert className="relative h-8 w-8" />
                        </span>
                        <span className="text-xl font-extrabold tracking-tight">{t('sos.pressForHelp')}</span>
                        <span className="text-[11px] font-semibold text-white/85">
                          {t('sos.secondsToCancelBefore', { COUNTDOWN_SECONDS })}
                        </span>
                      </button>

                      {(noPlace === 'denied' || noPlace === 'unavailable') && (
                        <div role="status" className="rounded-3xl bg-amber-500/15 p-3.5 ring-1 ring-amber-500/30">
                          <p className="text-[12px] font-semibold leading-relaxed text-amber-900">
                            {noPlace === 'denied' && !isNative
                              ? t('sos.locationIsBlockedFor2')
                              : t('sos.locationIsOffSo')}
                          </p>
                          <button onClick={() => void turnOnLocation()} disabled={asking}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-[12px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-60">
                            <Crosshair className="h-3.5 w-3.5" /> {asking ? t('sos.asking') : t('sos.turnOnLocation')}
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setPhase('guardians')}
                          className="flex items-center gap-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 text-left transition hover:bg-white"
                        >
                          <UserPlus className="h-4 w-4 flex-none text-rose-600" />
                          <span className="min-w-0">
                            <span className="block text-[12px] font-bold text-ink">{t('sos.guardians')}</span>
                            <span className="block text-[10px] font-semibold text-ink-faint">
                              {t('sos.saved', { n: guardians.length })}
                            </span>
                          </span>
                        </button>
                        {editingNumber ? (
                          <div className="rounded-2xl border border-rose-300/70 bg-white/80 px-2.5 py-2">
                            <label className="block text-[9px] font-bold uppercase tracking-wider text-ink-faint">
                              {t('sos.emergencyNumber')}
                            </label>
                            <input
                              value={numberDraft}
                              onChange={(e) => setNumberDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveNumber();
                                if (e.key === 'Escape') cancelNumber();
                              }}
                              inputMode="tel"
                              autoFocus
                              aria-label={t('sos.emergencyNumber')}
                              className="mt-0.5 h-7 w-full bg-transparent text-[13px] font-bold text-ink outline-none"
                            />
                            <div className="mt-1 flex gap-1">
                              <button onClick={saveNumber}
                                className="flex-1 rounded-lg bg-rose-600 py-1 text-[10px] font-bold text-white transition hover:bg-rose-700">
                                {t('sos.save')}
                              </button>
                              <button onClick={cancelNumber}
                                className="rounded-lg px-2 py-1 text-[10px] font-bold text-ink-muted transition hover:text-ink">
                                {t('sos.cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-stretch gap-1">
                            <a
                              href={`tel:${emergencyNumber}`}
                              className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-white/60 bg-white/60 px-3 py-2.5 transition hover:bg-white"
                            >
                              <Ambulance className="h-4 w-4 flex-none text-rose-600" />
                              <span className="min-w-0">
                                <span className="block truncate text-[12px] font-bold text-ink">
                                  {t('sos.call2', { emergencyNumber })}
                                </span>
                                <span className="block text-[10px] font-semibold text-ink-faint">
                                  {t('sos.ambulance2')}
                                </span>
                              </span>
                            </a>
                            {/* a button cannot live inside the anchor, so it sits beside it */}
                            <button
                              onClick={() => { setNumberDraft(emergencyNumber); setEditingNumber(true); }}
                              aria-label={t('sos.changeTheEmergencyNumber')}
                              title={t('sos.changeTheEmergencyNumber')}
                              className="grid w-9 flex-none place-items-center rounded-2xl border border-white/60 bg-white/60 text-ink-faint transition hover:bg-white hover:text-ink"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* what actually happens — no surprises mid-emergency */}
                      <div className="rounded-3xl border border-white/60 bg-white/50 p-3.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                          {t('sos.whatHappensWhenYou')}
                        </div>
                        <ol className="mt-2 space-y-1.5">
                          {STEPS.map(({ icon: Icon, text }, i) => (
                            <li key={i} className="flex items-start gap-2 text-[11px] font-semibold text-ink-soft">
                              <Icon className="mt-[1px] h-3.5 w-3.5 flex-none text-rose-500" />
                              <span>{t(text, { COUNTDOWN_SECONDS, WHO: `${t('sos.yourGuardiansAndYour')} ${t('sos.subscription')}` })}</span>
                            </li>
                          ))}
                        </ol>
                        {!audioSupported() && (
                          <p className="mt-2 text-[10px] font-semibold text-amber-700">
                            {t('sos.thisBrowserCannotPlay')}
                          </p>
                        )}
                      </div>

                      {/* the companion app — built and downloadable from here */}
                      <div className="rounded-3xl border border-dashed border-rose-300/70 bg-rose-500/[0.06] p-3.5">
                        <div className="flex items-start gap-2.5">
                          <span className="grid h-10 w-10 flex-none place-items-center rounded-2xl bg-rose-500/15 text-rose-600">
                            <Smartphone className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[13px] font-extrabold text-ink">{t('sos.guardianApp')}</div>
                            <p className="mt-1 text-[11px] font-medium leading-relaxed text-ink-soft">
                              {t('sos.aSmallAppFor')}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                          <a
                            href={`${reachable}/downloads/guardian.apk`}
                            download="guardian.apk"
                            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-600 py-2.5 text-[12px] font-bold text-white transition hover:bg-rose-700"
                          >
                            <Download className="h-3.5 w-3.5" />{' '}{t('sos.androidApp')}
                          </a>
                          <button
                            onClick={() => setPhase('guardians')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-300/70 bg-white/70 py-2.5 text-[12px] font-bold text-rose-700 transition hover:bg-white"
                          >
                            <UserPlus className="h-3.5 w-3.5" />{' '}{t('sos.addGuardian')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/50 px-6 py-4">
                  {phase === 'sent' ? (
                    <>
                      <span className="text-[11px] font-semibold text-ink-faint">
                        {t('sos.stayWhereYouAre')}
                      </span>
                      <button
                        onClick={standDown}
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-[13px] font-bold text-white transition hover:bg-emerald-700"
                      >
                        <ShieldCheck className="h-4 w-4" />{' '}{t('sos.imSafeNow')}
                      </button>
                    </>
                  ) : phase === 'guardians' ? (
                    <>
                      <button onClick={() => setPhase('ready')}
                        className="rounded-xl px-3 py-2 text-[12px] font-bold text-ink-muted transition hover:text-ink">
                        {t('sos.back')}
                      </button>
                      <span className="text-[11px] font-semibold text-ink-faint">
                        {t('sos.willBeAlerted', { n: guardians.length })}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] font-semibold text-ink-faint">
                      {t('sos.forImmediateDangerCall')}
                    </span>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
