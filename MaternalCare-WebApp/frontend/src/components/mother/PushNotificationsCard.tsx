import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlarmClock, BellOff, BellRing, Check, Loader2, Send, Smartphone } from 'lucide-react';
import { LiquidButton } from '@/components/ui/LiquidButton';
import { cn } from '@/lib/cn';
import { isNative } from '@/lib/native';
import { useT } from '@/i18n';
import { switchCheckIn } from '@/lib/localReminders';
import { checkIns, type CheckIn } from '@/lib/panels';
import {
  allowExactTiming, disablePush, enablePush, pushState, sendTest, type PushState,
} from '@/lib/push';
import { savedName, type TKey } from '@/i18n/translate';

/**
 * "Get reminders on this device" — the switch for browser notifications.
 *
 * Sits at the top of the reminders section because that is what it
 * notifies about. Five states, each with its own sentence; the important
 * one is `blocked`, where a button would do nothing and the only honest
 * answer is to say where the browser hides the setting.
 *
 * "Send a test" exists so she sees a notification arrive while she is
 * looking, rather than discovering at six in the morning whether it works.
 */
const CHECK_INS: [CheckIn, TKey][] = [['water', 'push.water'], ['mood', 'push.mood'], ['readings', 'push.weeklyReadings'], ['week', 'push.newWeek']];

export function PushNotificationsCard() {
  const { lang, t } = useT();
  // app only: the check-ins that come beside the reminders
  const [shown, setShown] = useState<Record<CheckIn, boolean> | null>(null);
  useEffect(() => { if (isNative) void checkIns().then(setShown); }, []);
  const [state, setState] = useState<PushState | 'checking'>('checking');
  const [devices, setDevices] = useState(0);
  // app only: whether Android will fire them on the minute (see lib/localReminders)
  const [exact, setExact] = useState(true);
  const [busy, setBusy] = useState<'enable' | 'disable' | 'test' | null>(null);
  const [note, setNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const refresh = () => pushState()
    .then((s) => { setState(s.state); setDevices(s.devices); setExact(s.exact); })
    .catch(() => setState('unsupported'));

  useEffect(() => { void refresh(); }, []);

  const say = (tone: 'ok' | 'bad', text: string) => {
    setNote({ tone, text });
    window.setTimeout(() => setNote(null), 6000);
  };

  const enable = async () => {
    setBusy('enable');
    try {
      const { devices: n } = await enablePush();
      setDevices(n); setState('on');
      say('ok', isNative ? t('push.thisPhoneWillShow') : t('push.thisDeviceWillBe'));
      void refresh();
    } catch (err) {
      say('bad', err instanceof Error ? savedName(t, err.message) : t('push.couldNotTurnNotifications'));
      void refresh();
    } finally { setBusy(null); }
  };

  const disable = async () => {
    setBusy('disable');
    try {
      const { devices: n } = await disablePush();
      setDevices(n); setState('off');
      say('ok', t('push.thisDeviceWillNot'));
    } catch (err) {
      say('bad', err instanceof Error ? savedName(t, err.message) : t('push.couldNotTurnNotifications2'));
    } finally { setBusy(null); }
  };

  const test = async () => {
    setBusy('test');
    try {
      const r = await sendTest(lang);
      say('ok', r.delivered > 0
        ? (isNative ? t('push.itIsInYour')
          : t('push.sentToDeviceIt', { delivered: r.delivered, x: r.delivered === 1 ? '' : 's' }))
        : t('push.thePushServiceDid'));
    } catch (err) {
      say('bad', err instanceof Error ? savedName(t, err.message) : t('push.couldNotSendA'));
    } finally { setBusy(null); }
  };

  const on = state === 'on';
  const Icon = state === 'blocked' ? BellOff : BellRing;

  const headline = {
    checking: t('push.checking'),
    unsupported: t('push.unsupported'),
    blocked: isNative ? t('push.blockedApp') : t('push.blockedSite'),
    off: isNative ? t('push.offApp') : t('push.offSite'),
    on: isNative ? t('push.onApp') : t('push.onSite'),
  }[state];

  const detail = {
    checking: '',
    unsupported: t('push.unsupportedWhy'),
    blocked: isNative
      ? t('push.blockedAppWhy')
      : t('push.blockedSiteWhy'),
    off: isNative
      ? t('push.offAppWhy')
      : t('push.offSiteWhy'),
    on: isNative
      ? (exact ? t('push.onExact') : t('push.onLate'))
      : devices > 1 ? t('push.onDevices', { n: devices }) : t('push.onOne'),
  }[state];

  const fixTiming = async () => {
    const ok = await allowExactTiming();
    setExact(ok);
    if (ok) say('ok', t('push.remindersWillNowArrive'));
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className={cn(
        'mb-5 flex flex-wrap items-center gap-4 rounded-3xl border px-5 py-4',
        on ? 'border-brand-300/60 bg-brand-500/[0.07]' : 'border-white/60 bg-white/55',
      )}
    >
      <span className={cn(
        'grid h-11 w-11 flex-none place-items-center rounded-2xl',
        on ? 'bg-brand-500 text-white shadow-md' : state === 'blocked' ? 'bg-amber-500/15 text-amber-600' : 'bg-brand-500/12 text-brand-600',
      )}>
        {state === 'checking' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" strokeWidth={2.1} />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[14px] font-extrabold text-ink">
          {headline}
          {on && (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700">
              <Check className="h-3 w-3" />{' '}{t('push.on')}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[12px] font-medium leading-relaxed text-ink-muted">{note ? '' : detail}</p>
        {note && (
          <p className={cn('mt-0.5 text-[12px] font-semibold', note.tone === 'ok' ? 'text-brand-700' : 'text-rose-600')}>
            {note.text}
          </p>
        )}
        {isNative && on && !exact && (
          <button
            onClick={fixTiming}
            className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-500/12 px-3 py-1.5 text-[12px] font-bold text-amber-700 ring-1 ring-amber-300/60"
          >
            <AlarmClock className="h-3.5 w-3.5" />{' '}{t('push.allowExactTiming')}
          </button>
        )}
      </div>

      {isNative && on && shown && (
        <div className="order-last flex basis-full flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-ink-muted">{t('push.alsoAskAbout')}</span>
          {CHECK_INS.map(([id, label]) => (
            <button
              key={id} type="button" aria-pressed={shown[id]}
              onClick={() => void switchCheckIn(id, !shown[id]).then(setShown)}
              className={cn('inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[12.5px] font-bold transition',
                shown[id] ? 'bg-brand-500/12 text-brand-700 ring-1 ring-brand-300/60' : 'bg-white/70 text-ink-muted ring-1 ring-black/5')}
            >
              {shown[id] && <Check className="h-3.5 w-3.5" />}{t(label)}
            </button>
          ))}
        </div>
      )}

      {(state === 'off' || state === 'on') && (
        /* on a phone the buttons take a row of their own rather than squeezing the text */
        <div className="flex basis-full items-center gap-2 sm:basis-auto sm:flex-none">
          {on && (
            <button
              onClick={test}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/70 bg-white/70 px-3.5 py-2.5 text-[12.5px] font-bold text-ink-soft transition hover:text-ink disabled:opacity-50"
            >
              {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{' '}{t('push.sendATest')}
            </button>
          )}
          {on ? (
            <button
              onClick={disable}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-[12.5px] font-bold text-ink-faint underline decoration-ink-faint/40 underline-offset-4 transition hover:text-rose-600 disabled:opacity-50"
            >
              {busy === 'disable' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{' '}{t('push.turnOff')}
            </button>
          ) : (
            <LiquidButton onClick={enable} disabled={busy !== null} icon={<Smartphone className="h-[18px] w-[18px]" />}>
              {busy === 'enable' ? t('push.asking') : t('push.turnOn')}
            </LiquidButton>
          )}
        </div>
      )}
    </motion.div>
  );
}
