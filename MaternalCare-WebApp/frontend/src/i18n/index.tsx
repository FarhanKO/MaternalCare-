import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { en } from '@/i18n/en';
import { bn } from '@/i18n/bn';
import { interpolate, type TFn, type TKey, type Vars } from '@/i18n/translate';

export { savedName, type TFn, type TKey } from '@/i18n/translate';

/**
 * Translation.
 *
 * Hand-rolled rather than react-i18next, and the reason is the shape of this
 * app's problem rather than a dislike of the library. Almost none of what a
 * mother reads here is a static UI string: her care plan, her risk assessment
 * and her reminders are sentences composed on the server out of her own
 * readings. A client-side translation library would only ever reach the chrome
 * around them, so the interesting half of the work — the Bangla string tables
 * in guidanceModel and riskModel — sits on the server either way. What is left
 * on this side is small enough that a dictionary, a hook and an interpolator
 * do the job without a dependency.
 *
 * Catalogs are complete by construction: bn.ts must implement every key in
 * en.ts. A missing translation is a compile error, so newly added interface
 * copy cannot silently fall back to English.
 *
 *   The language lives on her account, not only in this browser. She may open
 *   this on a borrowed phone; the app should not greet her in English because
 *   of it.
 */

export type Lang = 'en' | 'bn';

export const LANGUAGES: { code: Lang; label: string; english: string }[] = [
  { code: 'en', label: 'English', english: 'English' },
  { code: 'bn', label: 'বাংলা', english: 'Bangla' },
];

const DICT: Record<Lang, Record<TKey, string>> = { en, bn };


interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: TFn;
  /** Intl locale, for dates and numbers */
  locale: string;
  /** true while the change is being saved to her account */
  saving: boolean;
}

const LanguageContext = createContext<Ctx | null>(null);

const STORAGE_KEY = 'maternalcare.lang';

/** What to show before her account has answered — her browser's guess. */
function initialLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  // the link in a reset email says which language it was asked for in: she may
  // open it on another phone or browser, where nothing was ever chosen
  const linked = window.location.pathname === '/reset-password' && new URLSearchParams(window.location.search).get('lang');
  if (linked === 'en' || linked === 'bn') return linked;
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'en' || stored === 'bn') return stored;
  // Keep English as the default until the visitor chooses a language.
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  /** the language she picked on this visit before signing in, if she did */
  const picked = useRef<Lang | null>(null);

  /*
   * Her stored preference wins over the browser's guess, once it arrives.
   * Deliberately not blocking: the app renders immediately in the local guess
   * and corrects itself, rather than holding a white screen on a round trip.
   *
   * Asked per account, not once per page load: this used to run on mount
   * only, so a visitor got a 401 for nobody and a mother who then signed in
   * kept the browser's guess until she reloaded.
   *
   * Unless she pressed the switch on the way in: that is newer than what the
   * account remembers, so the account learns it instead.
   */
  useEffect(() => {
    if (!userId) return undefined;
    if (picked.current) {
      const choice = picked.current;
      picked.current = null;
      api.setLanguage(choice).catch(() => { /* it is still right in this browser */ });
      return undefined;
    }
    let cancelled = false;
    api.getLanguage()
      .then((l) => {
        if (cancelled || (l !== 'en' && l !== 'bn')) return;
        setLangState(l);
        window.localStorage.setItem(STORAGE_KEY, l);
      })
      .catch(() => { /* offline — the local choice stands */ });
    return () => { cancelled = true; };
  }, [userId]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    // switch first, persist after: the interface should not wait on a server
    setLangState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    if (!userId) { picked.current = next; return; }
    setSaving(true);
    api.setLanguage(next)
      .catch(() => { /* it is still right in this browser */ })
      .finally(() => setSaving(false));
  }, [userId]);

  const t = useCallback((key: TKey, vars?: Vars) => {
    return interpolate(DICT[lang][key], vars);
  }, [lang]);

  const value = useMemo<Ctx>(() => ({
    lang,
    setLang,
    t,
    locale: lang === 'bn' ? 'bn-BD' : 'en-GB',
    saving,
  }), [lang, setLang, t, saving]);

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useT() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useT must be used inside <LanguageProvider>');
  return ctx;
}

/**
 * A label as wide as its longest translation, so what stands beside it does
 * not move when the language changes. The other languages are laid out in the
 * same spot but never seen or read out.
 */
export function SteadyLabel({ k }: { k: TKey }) {
  const { lang } = useT();
  return (
    <span className="inline-grid justify-items-center">
      {LANGUAGES.map((l) => (
        <span
          key={l.code}
          aria-hidden={l.code !== lang || undefined}
          className={l.code === lang ? '[grid-area:1/1]' : 'invisible [grid-area:1/1]'}
        >
          {DICT[l.code][k]}
        </span>
      ))}
    </span>
  );
}

/**
 * Catalog completeness, enforced by TypeScript against the English keys.
 */
export function coverage(lang: Lang): number {
  return Object.keys(DICT[lang]).length === Object.keys(en).length ? 100 : 0;
}
