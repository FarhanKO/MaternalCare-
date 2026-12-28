/**
 * Notifications in the app: the app's half of lib/push.ts.
 *
 * On the web the server sends each reminder as a browser push. In the app the
 * phone shows them itself, from alarms it sets (lib/panels.ts), so they come
 * without a network. What only the server knows, a doctor's message or call,
 * reaches a closed app through Firebase; this phone's address is registered
 * when notifications are turned on and again at every start.
 *
 * Capacitor's LocalNotifications is still used for the two permissions, for a
 * one-off note, and to clear the plain reminders an older version scheduled.
 *
 * From Android 12 exact alarms are a permission she grants in settings.
 * Without it a panel can come some minutes late, which the card says.
 */
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { api } from '@/lib/api';
import { isNative } from '@/lib/native';
import { buildItems, checkIns, onPanelOpen, phoneToken, setCheckIn, showTestPanel, syncPanels, type CheckIn, type PanelInput } from '@/lib/panels';
import type { Lang } from '@/i18n';

const ENABLED_KEY = 'reminders.notify';
/** made by Panels.java */
const CHANNEL = 'messages';


/* -------------------------------------------------------------- state */

let enabled = false;
let enabledLoaded = false;
let last: PanelInput | null = null;

async function loadEnabled(): Promise<boolean> {
  if (enabledLoaded) return enabled;
  try {
    enabled = (await Preferences.get({ key: ENABLED_KEY })).value === 'true';
  } catch {
    enabled = false;
  }
  enabledLoaded = true;
  return enabled;
}

export type LocalReminderState = 'off' | 'on' | 'blocked';

/**
 * Where this phone stands: on (permission granted and she turned it on),
 * blocked (she refused the notification permission — only settings can
 * undo that), or off. `exact` says whether reminders will be on time.
 */
export async function localReminderState(): Promise<{ state: LocalReminderState; exact: boolean }> {
  const on = await loadEnabled();
  const perm = await LocalNotifications.checkPermissions();
  const exact = await exactAllowed();
  if (perm.display === 'denied') return { state: 'blocked', exact };
  return { state: on && perm.display === 'granted' ? 'on' : 'off', exact };
}

async function exactAllowed(): Promise<boolean> {
  try {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    return true;                                   // before Android 12 there is no such setting
  }
}

/** Open the "Alarms & reminders" setting; resolves with whether it is now allowed. */
export async function askExactTiming(): Promise<boolean> {
  try {
    return (await LocalNotifications.changeExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------- enable */

export async function enableLocalReminders(): Promise<void> {
  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') {
    throw new Error('Notifications were not allowed. You can allow them in the phone’s settings for MaternalCare+.');
  }
  enabled = true;
  enabledLoaded = true;
  await Preferences.set({ key: ENABLED_KEY, value: 'true' });
  if (last) await syncNotifications(last);
  await registerPhone().catch(() => { /* tried again at the next start */ });
}

export async function disableLocalReminders(): Promise<void> {
  enabled = false;
  enabledLoaded = true;
  await Preferences.set({ key: ENABLED_KEY, value: 'false' });
  const token = await phoneToken();
  if (token) await api.removePhone(token);
  if (last) await syncPanels(last, []);
}

/** A panel now, so she sees one arrive while looking. Its buttons work; nothing is saved. */
export const sendLocalTest = (lang: Lang) => showTestPanel(lang);

/** Say something once on this phone, now. Nothing when she has not turned notifications on. */
export async function notifyNow(title: string, body: string, url: string): Promise<void> {
  if (!isNative || (await localReminderState()).state !== 'on') return;
  await LocalNotifications.schedule({ notifications: [{ id: 2, title, body, channelId: CHANNEL, extra: { url } }] });
}

/* --------------------------------------------------------------- sync */

/**
 * Hand the phone everything it may show. Called with every change and on
 * every open of the app; a no-op in a browser or while she has it off.
 */
export async function syncNotifications(input: PanelInput): Promise<void> {
  last = input;
  if (!isNative || (await localReminderState()).state !== 'on') return;
  await clearOld();
  await syncPanels(input, buildItems(input, await checkIns()));
}

export async function switchCheckIn(which: CheckIn, on: boolean): Promise<Record<CheckIn, boolean>> {
  const next = await setCheckIn(which, on);
  if (last) await syncNotifications(last);
  return next;
}

/** Up to this version reminders were LocalNotifications; both would show. */
async function clearOld() {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length > 0) await LocalNotifications.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
}

/* ------------------------------------------------- messages and calls */

/** Tell the server where this phone is, when notifications are on. False when it cannot be reached this way. */
export async function registerPhone(): Promise<boolean> {
  if (!isNative || (await localReminderState()).state !== 'on') return false;
  const token = await phoneToken();
  if (!token) return false;
  return (await api.addPhone(token)).app;
}

/** For the doctor's app: can messages reach it, and does the server have this phone? */
export async function phoneAlerts(): Promise<{ possible: boolean; state: LocalReminderState; emails: boolean }> {
  const token = await phoneToken();
  const [{ state }, status] = await Promise.all([localReminderState(), api.getPushStatus(undefined, token ?? undefined)]);
  return { possible: Boolean(token) && status.app, state: state === 'on' && !status.thisPhone ? 'off' : state, emails: status.emails };
}

/* ---------------------------------------------------------------- taps */

/** Where a pressed notification wants the app to go, delivered to `go`. */
export function onReminderTap(go: (url: string) => void): () => void {
  if (!isNative) return () => {};
  const off = onPanelOpen(go);
  const handle = LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const url = a.notification.extra?.url;
    if (typeof url === 'string') go(url);
  });
  return () => { off(); void handle.then((h) => h.remove()); };
}
