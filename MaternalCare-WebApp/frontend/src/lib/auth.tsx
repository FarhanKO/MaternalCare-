import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '@/lib/api';
import type { AuthUser } from '@/data/records';

/**
 * Who is signed in, for the whole client.
 *
 * The session itself is an httpOnly cookie the browser sends on its own — this
 * holds only what the app needs to *render*: her name, her role, her stage.
 * The token is deliberately unreachable from JavaScript, so there is nothing
 * here for an XSS bug to steal.
 */

interface Ctx {
  user: AuthUser | null;
  /** null while the first session check is still in flight */
  loading: boolean;
  signOut: () => Promise<void>;
  refresh: () => void;
  /**
   * Adopt an account the server has just signed in, by sign-in or by
   * registration: both answer with the user and set the session, and the
   * screen that asked decides when to move on.
   */
  acceptSession: (user: AuthUser) => void;
}

const AuthContext = createContext<Ctx | null>(null);

/** Where each kind of account lands after signing in. */
export const portalFor = (role: string) =>
  role === 'mother' ? '/mother' : role === 'admin' ? '/admin' : '/doctor';

/**
 * Where signing in leads: back to what they were opening, else their portal.
 * An admin always lands on the admin page, and nobody else is sent there.
 */
export function landingFor(role: string, from?: string) {
  const admins = /^\/admin(?=$|[/?#])/.test(from ?? '');
  return from && admins === (role === 'admin') ? from : portalFor(role);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    api.getSession()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const acceptSession = useCallback((u: AuthUser) => {
    setUser(u);
    setLoading(false);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, signOut, refresh, acceptSession }),
    [user, loading, signOut, refresh, acceptSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/**
 * Wraps a route that needs an account.
 *
 * Renders nothing at all while the session is being checked. Showing the page
 * first and redirecting after would flash somebody else's dashboard shape at a
 * signed-out visitor, and on a slow connection that flash is long enough to
 * read.
 *
 * `from` is carried through so signing in returns her to what she was
 * actually trying to open.
 */
export function RequireAuth({
  children, role,
}: {
  children: ReactNode;
  role?: AuthUser['role'] | AuthUser['role'][];
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return null;
  if (!user) return <Navigate to="/signin" state={{ from: location.pathname + location.search }} replace />;

  if (role) {
    const allowed = Array.isArray(role) ? role : [role];
    if (!allowed.includes(user.role)) {
      return <Navigate to="/" replace />;
    }
  }
  return <>{children}</>;
}
