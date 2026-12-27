import { AnimatePresence } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { HeartHandshake, Link2, QrCode, RefreshCw } from 'lucide-react';
import { Dashboard } from '@/components/Dashboard';
import { ScanCode } from '@/components/ScanCode';
import { SosScreen } from '@/components/SosScreen';
import {
  api, ApiError, apiBase, forgetToken, invitedCode, pairWith, readInvite, savedToken, setApiBase,
  type Dashboard as Data, type SosAlert,
} from '@/lib/api';
import { notify, startEmergency, stopEmergency, releaseScreen, unlockAudio } from '@/lib/alert';
import { isNative, nativeAlarmOff, nativeAlarmOn, startNativeWatch, stopNativeWatch, syncGuardianWidget } from '@/lib/native';

/** How often the app asks whether she has raised an alert. */
const POLL_IDLE = 12000;
const POLL_ALERT = 5000;

export function App() {
  // a new code means a new pairing, whatever is kept from before
  const [token, setToken] = useState(() => (invitedCode ? null : savedToken()));
  const [pairText, setPairText] = useState(invitedCode && `${invitedCode.slice(0, 4)} ${invitedCode.slice(4)}`);
  const [pairing, setPairing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [pairError, setPairError] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [alert, setAlert] = useState<SosAlert | null>(null);
  const [error, setError] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  const ringing = useRef(false);
  const known = useRef<string | null>(null);

  /* iOS will not play a sound that no gesture started, and an SOS arrives
     from a poll. The first touch anywhere opens the audio context so the
     alarm is not silent when it matters. */
  useEffect(() => {
    const open = () => unlockAudio();
    window.addEventListener('pointerdown', open, { once: true });
    window.addEventListener('touchstart', open, { once: true });
    return () => {
      window.removeEventListener('pointerdown', open);
      window.removeEventListener('touchstart', open);
    };
  }, []);

  /** She took this phone's access back. */
  const ended = useCallback(() => {
    forgetToken();
    if (ringing.current) { ringing.current = false; stopEmergency(); releaseScreen(); }
    known.current = null;
    void nativeAlarmOff();
    void stopNativeWatch();
    setToken(null); setData(null); setAlert(null); setError(''); setPairText('');
    setPairError('This phone is no longer connected to her. Ask her for a new code.');
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const d = await api.dashboard(token);
      setData(d);
      setAlert(d.alert);
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_PAIRED') ended();
      else setError((e as Error).message);
    }
  }, [token, ended]);

  useEffect(() => { load(); }, [load]);

  // hand the pairing to the native watcher so it survives the app being closed
  useEffect(() => {
    if (!token || !data || !isNative()) return;
    // the native watcher must poll the same server the web layer paired with
    void startNativeWatch(token, apiBase(), data.overview.motherName);
  }, [token, data]);

  // The widgets use the same guardian-approved summary shown on this screen.
  useEffect(() => {
    if (!data) return;
    void syncGuardianWidget({
      overview: {
        motherName: data.overview.motherName,
        week: data.overview.week,
        daysToGo: data.overview.daysToGo,
        status: data.overview.status,
        vitals: { systolic: data.overview.vitals.systolic, diastolic: data.overview.vitals.diastolic },
      },
      emergencyNumber: data.emergencyNumber,
      alertActive: Boolean(alert),
    });
  }, [data, alert]);

  // the alert is polled on its own, faster and far smaller than the dashboard
  useEffect(() => {
    if (!token) return undefined;
    let stop = false;

    const check = async () => {
      try {
        const { alert: live } = await api.alert(token);
        if (stop) return;
        setAlert(live);

        if (live && live.id !== known.current) {
          known.current = live.id;
          setAcknowledged(false);
          if (!ringing.current) {
            ringing.current = true;
            // the APK alarms on the alarm stream, which silent mode cannot mute
            const nativeRang = await nativeAlarmOn();
            if (!nativeRang) {
              startEmergency();
              if (document.visibilityState !== 'visible') {
                notify('Emergency', `${data?.overview.motherName ?? 'She'} needs help now.`);
              }
            }
          }
        }
        if (!live && ringing.current) {
          ringing.current = false;
          stopEmergency();
          void nativeAlarmOff();
          releaseScreen();
        }
      } catch (e) {
        // anything else: keep whatever is on screen rather than blanking it
        if (!stop && e instanceof ApiError && e.code === 'NOT_PAIRED') ended();
      }
    };

    check();
    const id = window.setInterval(check, alert ? POLL_ALERT : POLL_IDLE);
    return () => { stop = true; window.clearInterval(id); };
  }, [token, alert, data?.overview.motherName, ended]);

  useEffect(() => () => { stopEmergency(); releaseScreen(); }, []);

  const acknowledge = async () => {
    if (!token) return;
    try {
      await api.acknowledge(token);
      setAcknowledged(true);
      stopEmergency();
      await nativeAlarmOff();
    } catch { /* she still sees the alert either way */ }
  };

  const pair = useCallback(async (text: string) => {
    setPairing(true);
    setPairError('');
    try {
      const next = await pairWith(text);
      setData(null); setAlert(null); setError(''); setScanning(false);
      setToken(next);
    } catch (e) {
      setScanning(false);
      setPairError((e as Error).message);
    } finally { setPairing(false); }
  }, []);

  // The web page her QR code opens offers a maternalcare:// link, which opens
  // the installed app with the code in it. Android may hand over the same link
  // again at the next launch, with its code long spent: a failure then leaves
  // the pairing this phone already has alone.
  useEffect(() => {
    if (!isNative()) return undefined;
    let mounted = true;
    let remove: (() => Promise<void>) | undefined;
    const accept = (url?: string) => {
      if (!mounted || !url) return;
      void pair(url);
    };
    void (async () => {
      const launch = await CapacitorApp.getLaunchUrl();
      accept(launch?.url);
      const listener = await CapacitorApp.addListener('appUrlOpen', ({ url }) => accept(url));
      remove = () => listener.remove();
    })();
    return () => {
      mounted = false;
      void remove?.();
    };
  }, [pair]);

  /* ---------------------------------------------------------- no link */
  if (!token) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="glass w-full max-w-sm rounded-4xl p-7">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-3xl bg-brand-500/12 text-brand-600">
            <Link2 className="h-7 w-7" />
          </span>
          <h1 className="mt-3 text-center text-xl font-extrabold tracking-tight text-ink">
            Pair this app
          </h1>
          <p className="mt-1.5 text-center text-[12.5px] font-medium leading-relaxed text-ink-muted">
            Put in the code she gave you, or scan her QR code.
          </p>

          {scanning ? (
            <ScanCode
              onClose={() => setScanning(false)}
              onFound={(text) => { if (!readInvite(text)) return false; void pair(text); return true; }}
            />
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void pair(pairText); }}>
              <input
                value={pairText}
                onChange={(e) => { setPairText(e.target.value); setPairError(''); }}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="0000 0000"
                aria-label="Pairing code"
                className="mt-4 h-14 w-full rounded-2xl border border-white/60 bg-white/80 px-3.5 text-center text-2xl font-extrabold tabular-nums tracking-[0.08em] text-ink outline-none placeholder:text-ink/20 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20"
              />

              {pairError && (
                <p role="alert" className="mt-2 text-center text-[12px] font-bold leading-relaxed text-rose-600">{pairError}</p>
              )}

              <button type="submit" disabled={pairing || !pairText.trim()}
                className="mt-2.5 w-full rounded-2xl bg-brand-500 py-3 text-[13px] font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-60">
                {pairing ? 'Pairing…' : 'Pair'}
              </button>
              <button type="button" onClick={() => { setPairError(''); setScanning(true); }}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/60 bg-white/70 py-3 text-[13px] font-extrabold text-ink-soft transition hover:bg-white">
                <QrCode className="h-4 w-4" /> Scan QR code
              </button>
            </form>
          )}

          {/* her QR code opened in an Android browser: only the app rings through silent mode */}
          {!isNative() && /Android/i.test(navigator.userAgent) && (
            <div className="mt-4 border-t border-ink/10 pt-3 text-center text-[12px] font-semibold leading-relaxed text-ink-muted">
              On Android, use the app. It can sound the alarm when this page is closed.
              <div className="mt-1.5 flex justify-center gap-4">
                <a href={invitedCode ? `maternalcare://guardian/?c=${invitedCode}&api=${encodeURIComponent(apiBase())}` : 'maternalcare://guardian/'}
                  className="font-bold text-brand-600 underline underline-offset-2">Open the app</a>
                <a href={`${apiBase().replace(/\/api$/, '')}/downloads/guardian.apk`} download="guardian.apk"
                  className="font-bold text-brand-600 underline underline-offset-2">Get the app</a>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ----------------------------------------------------------- error */
  if (error && !data) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="glass w-full max-w-sm rounded-4xl p-7 text-center">
          <h1 className="text-lg font-extrabold text-ink">Cannot reach her account</h1>
          <p className="mt-1.5 text-[12.5px] font-medium text-ink-muted">{error}</p>

          {/* the link may carry an address this phone cannot see — say so
              and let it be corrected here rather than needing a new build */}
          <div className="mt-4 rounded-2xl border border-white/60 bg-white/60 p-3 text-left">
            <label className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
              Server address
            </label>
            <input
              defaultValue={apiBase()}
              onBlur={(e) => setApiBase(e.target.value)}
              aria-label="Server address"
              className="mt-1 h-9 w-full rounded-xl border border-white/60 bg-white/80 px-2.5 text-[11px] font-semibold text-ink outline-none focus:border-brand-400"
            />
            <p className="mt-1 text-[10px] font-medium leading-relaxed text-ink-faint">
              On a phone this cannot be “localhost” — use the computer’s address
              on your wifi, like http://192.168.0.12:3000/api
            </p>
          </div>

          <button onClick={load}
            className="mt-3 inline-flex items-center gap-1.5 rounded-2xl bg-brand-500 px-4 py-2.5 text-[12px] font-bold text-white">
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------- loading */
  if (!data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="text-center">
          <HeartHandshake className="mx-auto h-8 w-8 animate-pulse text-brand-500" />
          <p className="mt-2 text-[12px] font-semibold text-ink-muted">Loading…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Dashboard data={data} token={token} />
      <AnimatePresence>
        {alert && (
          <SosScreen
            alert={alert}
            motherName={data.overview.motherName}
            emergencyNumber={data.emergencyNumber}
            acknowledged={acknowledged}
            onAcknowledge={acknowledge}
          />
        )}
      </AnimatePresence>
    </>
  );
}
