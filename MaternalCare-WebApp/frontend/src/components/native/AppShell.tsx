/**
 * What the app does differently from the site, in two small pieces.
 *
 * Both are mounted only when lib/native says this is the app; in a browser
 * neither exists.
 */
import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { portalFor, useAuth } from '@/lib/auth';
import { onReminderTap, registerPhone } from '@/lib/localReminders';
import { syncPanels } from '@/lib/panels';
import { useT } from '@/i18n';
import { runBack } from '@/lib/backStack';
import { callIsLive, keepCallOnScreen } from '@/lib/callPip';

/**
 * Where the app opens.
 *
 * The site opens on its landing page; the app has nothing to sell and opens
 * on her portal — or the sign-in screen, when there is no one to open it for.
 * Nothing is rendered while the session is still being checked, for the same
 * reason RequireAuth renders nothing: the alternative is a flash of the
 * wrong screen.
 */
export function AppHome() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/signin" replace />;
  return <Navigate to={portalFor(user.role)} replace />;
}

/* the screens the app opens on; from these, back means "close the app" */
const ROOTS = new Set(['/', '/signin', '/mother', '/doctor']);

/**
 * The hardware back button.
 *
 * Android hands it to the app rather than the WebView, so without this it
 * closes the app from any screen. Inside the app it goes back a page, as a
 * browser would; on the screens the app opens on, it closes the app, which
 * is what every other app on the phone does.
 */
export function BackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // a pressed notification opens what it is about
  useEffect(() => onReminderTap((url) => navigate(url)), [navigate]);

  // this phone's address, told again at every start: Firebase changes it, and a new sign-in is a new session
  const { user } = useAuth();
  const { lang } = useT();
  const who = user?.id;
  useEffect(() => {
    if (!who) return;
    void syncPanels({ userId: String(who), lang, reminders: [], pregnancy: null }).catch(() => { /* an older build */ });
    void registerPhone().catch(() => { /* offline: the next start */ });
  }, [who, lang]);

  useEffect(() => {
    const handle = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      // a full-screen call shrinks to its small window first
      if (runBack()) return;
      if (!ROOTS.has(pathname) && canGoBack) { navigate(-1); return; }
      // closing the app would end a call: it stays, small, over the next one
      if (callIsLive()) void keepCallOnScreen().then((kept) => (kept ? undefined : CapacitorApp.minimizeApp()));
      else void CapacitorApp.exitApp();
    });
    return () => { void handle.then((h) => h.remove()); };
  }, [pathname, navigate]);

  return null;
}
