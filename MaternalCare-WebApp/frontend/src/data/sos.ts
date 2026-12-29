/** Emergency alerts, the guardians they reach, and where she was. */
import { isNative, serverUrl } from '@/lib/native';
import type { TFn, TKey } from '@/i18n/translate';

export type AlertStatus = 'active' | 'safe' | 'cancelled';
export type Channel = 'in-app' | 'guardian-app' | 'sms';
/** `alerted` actually landed; `pending` is recorded but not yet deliverable. */
export type DeliveryState = 'alerted' | 'pending';

export interface SosNotification {
  id: string;
  recipient: string;
  relation?: string;
  channel: Channel;
  state: DeliveryState;
  detail?: string;
}

export interface SosLocation { lat: number; lng: number; accuracy?: number }

export interface SosAlert {
  id: string;
  patientId: string;
  patientName?: string;
  triggeredAt: string;
  location: SosLocation | null;
  locationNote?: string;
  status: AlertStatus;
  closedAt?: string;
  closedBy?: string;
  notifications: SosNotification[];
  /** how many were genuinely reached */
  reached: number;
  /** her configured emergency line, so responders dial the right one */
  emergencyNumber?: string;
}

export interface Guardian {
  id: string;
  name: string;
  relation?: string;
  phone?: string;
  appLinked: boolean;
  /** what their phone holds — a credential, never shown */
  token: string;
}

export const CHANNEL_META: Record<Channel, { label: string; note: TKey }> = {
  'in-app': { label: 'MaternalCare+', note: 'sos.seenOnTheirPortal' },
  'guardian-app': { label: 'Guardian app', note: 'sos.fullScreenAlarmOn' },
  sms: { label: 'No app yet', note: 'sos.callThem' },
};

export const RELATIONS = [
  'Husband', 'Mother', 'Father', 'Sister', 'Brother',
  'Mother-in-law', 'Friend', 'Neighbour',
];

/** How long the mother has to change her mind before the alert goes out. */
export const COUNTDOWN_SECONDS = 5;

/** Shown until her own number loads; the emergency line differs by country. */
export const DEFAULT_EMERGENCY = '999';

/**
 * The API host, used for the guardian QR code and the APK download.
 *
 * Asked each time rather than compiled in, because it is different in each
 * place this bundle runs: the address typed on the app's sign-in screen; a
 * split deployment's VITE_API_URL; the Vite dev server's :3000; and, when
 * Express serves the built client itself, simply this page's own origin.
 */
export const apiOrigin = (): string => {
  const configured = isNative ? serverUrl() : (import.meta.env.VITE_API_URL as string | undefined);
  if (configured) return configured.replace(/\/api$/, '');
  if (import.meta.env.DEV) return 'http://localhost:3000';
  return typeof window !== 'undefined' ? window.location.origin : '';
};

/** A map link that needs no API key and opens anywhere. */
export const mapLink = (l: SosLocation) =>
  `https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=17/${l.lat}/${l.lng}`;

export const formatCoords = (l: SosLocation) =>
  `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}`;

/** "just now" / "4 min ago" — an alert is always recent enough for this. */
export function sinceLabel(iso: string, t: TFn) {
  const secs = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 45) return t('sos.justNow');
  const mins = Math.round(secs / 60);
  if (mins < 60) return t('sos.minAgo', { mins });
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? t('sos.hAgo', { hrs }) : new Date(iso).toLocaleDateString();
}
