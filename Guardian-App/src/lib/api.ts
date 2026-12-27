/**
 * Transport only. Every rule about what a guardian may see, and every piece
 * of interpretation ("her BP is climbing, here is what to do"), lives in the
 * server's Model layer (models/guardianModel.js). This file just carries it.
 */

import { Capacitor } from '@capacitor/core';

/**
 * Where the server is.
 *
 * A code read out over the phone cannot carry an address, so the app has one
 * of its own: the live site inside the APK, and the place the page came from
 * on the web. Her QR code does carry one, and that one wins and is stored
 * beside the token, so the same APK still works against a laptop on the wifi.
 */
const API_KEY = 'guardian.api';

const HOME = (import.meta.env.VITE_API_URL as string | undefined)
  ?? (Capacitor.isNativePlatform() ? 'https://maternalcare-l9mp.onrender.com/api'
    : import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:3000/api`
      : `${window.location.origin}/api`);

const readApiBase = () => {
  const fromUrl = new URLSearchParams(window.location.search).get('api');
  if (fromUrl) {
    localStorage.setItem(API_KEY, fromUrl);
    return fromUrl;
  }
  return localStorage.getItem(API_KEY) ?? HOME;
};

let BASE = readApiBase();

export const apiBase = () => BASE;

/** Lets a guardian point the app at the right server if the link was stale. */
export const setApiBase = (url: string) => {
  BASE = url.replace(/\/+$/, '');
  localStorage.setItem(API_KEY, BASE);
};

export interface Overview {
  motherName: string;
  week: number | null;
  dueDate: string | null;
  daysToGo: number | null;
  status: 'settled' | 'watch' | 'high';
  lastReadingOn: string | null;
  vitals: {
    systolic: number | null;
    diastolic: number | null;
    sugar: number | null;
    weightKg: number | null;
    tempC: number | null;
  };
}

export interface Insight {
  level: 'urgent' | 'watch' | 'info';
  /** what she may be going through */
  facing: string;
  /** what this guardian can actually do */
  help: string;
}

export interface SosNotification {
  id: string;
  recipient: string;
  relation?: string;
  channel: string;
  state: string;
  detail?: string;
}

export interface SosAlert {
  id: string;
  triggeredAt: string;
  location: { lat: number; lng: number; accuracy?: number } | null;
  locationNote?: string;
  status: string;
  notifications: SosNotification[];
}

export interface Dashboard {
  guardian: { name: string; relation?: string };
  overview: Overview;
  insight: Insight[];
  alert: SosAlert | null;
  emergencyNumber: string;
}

export interface VitalPoint {
  date: string;
  systolic: number | null;
  diastolic: number | null;
  sugar: number | null;
  weightKg: number | null;
  tempC: number | null;
}

/** `code` is the server's own word for what went wrong; NOT_PAIRED ends the pairing. */
export class ApiError extends Error {
  code?: string;

  constructor(message: string, code?: string) { super(message); this.code = code; }
}

async function refusal(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    if (body?.error) return new ApiError(body.error, body.code);
  } catch { /* not JSON */ }
  return new ApiError(`Request failed (${res.status})`);
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`);
  if (!res.ok) throw await refusal(res);
  return (await res.json()).data as T;
}

export const api = {
  dashboard: (token: string) => get<Dashboard>(`/guardian/${token}`),
  vitals: (token: string) => get<VitalPoint[]>(`/guardian/${token}/vitals`),
  alert: (token: string) =>
    get<{ alert: SosAlert | null; emergencyNumber: string }>(`/guardian/${token}/alert`),

  /** "I'm on my way" — shows on her screen as who is actually coming. */
  acknowledge: async (token: string) => {
    const res = await fetch(`${apiBase()}/guardian/${token}/ack`, { method: 'POST' });
    if (!res.ok) throw new Error('Could not send that');
    return (await res.json()).data as SosAlert;
  },
};

/** The link token is this app's only credential, so it persists locally. */
const KEY = 'guardian.token';

export const savedToken = () => {
  const fromUrl = new URLSearchParams(window.location.search).get('t');
  if (fromUrl) {
    localStorage.setItem(KEY, fromUrl);
    // readApiBase() has already taken the api param by this point
    // keep both out of the address bar and out of any screenshot they share
    window.history.replaceState({}, '', window.location.pathname);
    return fromUrl;
  }
  return localStorage.getItem(KEY);
};

export const forgetToken = () => localStorage.removeItem(KEY);

/* -------------------------------------------------------------- pairing */

interface Invite { code?: string; token?: string; api?: string }

/**
 * What she sent, whichever way: "4827 1936" typed or pasted (Bangla digits
 * too), a whole message with the code in it, the text of her QR code, or an
 * invitation link from before there were codes.
 */
export function readInvite(input: string): Invite | null {
  const text = input.trim().replace(/[\u09e6-\u09ef]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  if (/^\S+:\/\/\S+$/.test(text)) {
    try {
      const q = new URL(text).searchParams;
      const api = q.get('api') ?? undefined;
      const code = q.get('c')?.replace(/\D/g, '');
      const token = q.get('t');
      if (code?.length === 8) return { code, api };
      if (token) return { token, api };
    } catch { /* not a link */ }
    return null;
  }
  const bare = text.replace(/[\s-]/g, '');
  if (/^\d{8}$/.test(bare)) return { code: bare };
  if (/^[A-Za-z0-9_-]{16,}$/.test(text)) return { token: text };
  const inside = /(?:^|\D)(\d{4})[\s-]?(\d{4})(?!\d)/.exec(text);
  return inside ? { code: inside[1] + inside[2] } : null;
}

/** The code in a QR code opened with the phone's own camera, once, and out of the address bar. */
export const invitedCode: string = (() => {
  const q = new URLSearchParams(window.location.search);
  const code = q.get('c')?.replace(/\D/g, '') ?? '';
  if (q.has('c')) window.history.replaceState({}, '', window.location.pathname);
  return code.length === 8 ? code : '';
})();

/** Swap a code for this phone's own token and keep it. Throws with words to show. */
export async function pairWith(input: string): Promise<string> {
  const invite = readInvite(input);
  if (!invite) throw new ApiError('A code has eight digits, like 4827 1936');

  if (invite.token) {
    localStorage.setItem(KEY, invite.token);
    if (invite.api) setApiBase(invite.api);
    return invite.token;
  }

  // an address kept from an earlier pairing may be a laptop that is long gone
  const places = invite.api ? [invite.api] : [...new Set([BASE, HOME])];
  let error = new ApiError('Cannot reach the server. Check this phone’s internet, then try again.');
  for (const place of places) {
    let res: Response;
    try {
      res = await fetch(`${place.replace(/\/+$/, '')}/guardian/pair`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: invite.code }),
      });
    } catch { continue; }
    if (!res.ok) { error = await refusal(res); continue; }
    const { token } = (await res.json()).data as { token: string };
    setApiBase(place);
    localStorage.setItem(KEY, token);
    return token;
  }
  throw error;
}
