import { useEffect, useState } from 'react';
import { BellOff, BellRing, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { isNative } from '@/lib/native';
import { phoneAlerts } from '@/lib/localReminders';
import { disablePush, enablePush, pushState, sendTest, type PushState } from '@/lib/push';

const LATER = 'doctor.message-alerts.later';

/**
 * "Tell me when a patient writes", for a doctor's own device. Every state is
 * one short line. `nudge` is the copy on the overview: it is there only while
 * alerts are off, and "Not now" puts it away on this device.
 */
export function MessageAlerts({ nudge = false }: { nudge?: boolean }) {
  const [state, setState] = useState<PushState | 'app' | 'checking'>('checking');
  const [emails, setEmails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [later, setLater] = useState(() => { try { return localStorage.getItem(LATER) === '1'; } catch { return false; } });

  useEffect(() => {
    let live = true;
    // the app is reached through Firebase; without it on either side, only email and the website remain
    const ask = isNative
      ? phoneAlerts().then((s) => { if (live) { setEmails(s.emails); setState(s.possible ? s.state : 'app'); } })
      : pushState().then((s) => { if (live) setState(s.state); });
    ask.catch(() => { if (live) setState(isNative ? 'app' : 'unsupported'); });
    return () => { live = false; };
  }, []);

  const act = async (work: () => Promise<string>) => {
    setBusy(true); setNote(null);
    try { setNote({ bad: false, text: await work() }); } catch (err) { setNote({ bad: true, text: err instanceof Error ? err.message : 'That did not work' }); } finally { setBusy(false); }
  };

  if (state === 'checking' || (nudge && (state !== 'off' || later))) return null;

  const on = state === 'on';
  const line = {
    off: 'Get a notification when a patient writes to you.',
    on: 'You get a notification when a patient writes to you.',
    blocked: 'Notifications are blocked. ' + (isNative ? 'Allow them for MaternalCare+ in the phone’s settings.' : 'Allow them for this site in your browser’s settings.'),
    unsupported: 'This browser cannot show notifications. Open the site in Chrome, Edge or Firefox.',
    app: emails ? 'We email you when a patient has waited 3 hours. For instant notifications, open the site in Chrome.' : 'For notifications when a patient writes, open the site in Chrome.',
  }[state];
  const Icon = state === 'blocked' || state === 'unsupported' ? BellOff : BellRing;
  const small = 'rounded-xl px-3 py-2 text-[12.5px] font-bold transition disabled:opacity-50';

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-white/60 bg-white/60 px-4 py-3', nudge && 'mb-6')}>
      <Icon className={cn('h-5 w-5 flex-none', on ? 'text-emerald-600' : 'text-peach-600')} />
      <p role={note ? 'status' : undefined} className={cn('min-w-0 flex-1 basis-44 text-[13px] font-semibold leading-snug', note?.bad ? 'text-rose-600' : 'text-ink-soft')}>{note?.text ?? line}</p>
      {state === 'off' && (
        <div className="flex items-center gap-1">
          <button type="button" disabled={busy} className={cn(small, 'inline-flex items-center gap-1.5 bg-peach-500 text-white hover:bg-peach-600')}
            onClick={() => void act(async () => { await enablePush(); if (isNative && (await phoneAlerts()).state !== 'on') throw new Error('That did not work. Check your connection and try again.'); setState('on'); return 'Done. This device will tell you.'; })}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Turn on
          </button>
          {nudge && <button type="button" className={cn(small, 'text-ink-muted hover:text-ink')} onClick={() => { try { localStorage.setItem(LATER, '1'); } catch { /* asked again next time */ } setLater(true); }}>Not now</button>}
        </div>
      )}
      {on && (
        <div className="flex items-center gap-1">
          <button type="button" disabled={busy} className={cn(small, 'bg-white/80 text-ink-soft hover:text-ink')}
            onClick={() => void act(async () => ((isNative ? await api.sendTestPush() : await sendTest()).delivered ? 'Sent. It should appear in a moment.' : 'It did not arrive. Turn this off and on again.'))}>Test</button>
          <button type="button" disabled={busy} className={cn(small, 'text-ink-muted hover:text-rose-600')}
            onClick={() => void act(async () => { await disablePush(); setState('off'); return 'This device will stay quiet.'; })}>Turn off</button>
        </div>
      )}
    </div>
  );
}
