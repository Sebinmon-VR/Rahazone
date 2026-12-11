import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { api, errorMessage, getToken, loadToken, saveToken, setUnauthorizedHandler } from './api';
import { applySettings } from './format';
import { clearStore, prefetch, restore, startSession } from './store';
import type { Settings, User } from './types';

interface AuthCtx {
  user: User | null;
  /** True while the saved sign-in is being read from the phone at launch: a moment, no network */
  loading: boolean;
  /**
   * Set while a saved sign-in is being confirmed with the server and there is nothing to show
   * meanwhile. `error` says why the server could not be asked; `retry` asks again.
   */
  confirming: { error: string | null } | null;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);

/** What the main tabs need: asked for straight after sign-in so they are ready when opened. */
const mainPaths = (user: User) => user.role === 'tenant'
  ? ['/tenant/home']
  : ['/projects/portfolio', '/distributions/summary', '/distributions', '/projects'];

/** Currency and financial-year settings; the app still works with the defaults if this fails. */
const fetchSettings = () => api<Settings>('/settings').catch(() => null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState<AuthCtx['confirming']>(null);
  /** Bumped on every sign-in and sign-out, so an answer to an older question is ignored. */
  const turn = useRef(0);

  /** Asks the server who the saved sign-in belongs to. A rejected one signs out via the handler. */
  const confirm = async (saved: { user: User; settings: Settings | null } | null) => {
    const mine = ++turn.current;
    const [me, settings] = await Promise.all([api<{ user: User }>('/auth/me'), fetchSettings()]);
    if (mine !== turn.current) return false;
    applySettings(settings ?? saved?.settings ?? null);
    startSession(me.user, settings ?? saved?.settings ?? null);
    setUser(me.user);
    if (!saved) prefetch(mainPaths(me.user));
    return true;
  };

  /** With nothing saved to show, the app waits on the server: visibly, and with a way out. */
  const confirmFromNothing = async () => {
    setConfirming({ error: null });
    const asked = turn.current + 1;
    try {
      if (await confirm(null)) setConfirming(null);
    } catch (e) {
      if (asked !== turn.current) return; // a newer sign-in or check has taken over
      // A rejected sign-in has been dropped already and goes to the sign-in screen;
      // anything else (no connection, server down) stays here with the reason.
      setConfirming(getToken() ? { error: errorMessage(e) } : null);
    }
  };

  useEffect(() => {
    const signedOut = () => { turn.current++; setUser(null); setConfirming(null); clearStore(); };
    setUnauthorizedHandler(signedOut);
    (async () => {
      try {
        if (!await loadToken()) return;
        const saved = await restore();
        if (saved) {
          // Open straight into the app with what was saved last time, then confirm the sign-in
          // and refresh in the background. An expired token signs the user out via the handler.
          applySettings(saved.settings);
          setUser(saved.user);
          setLoading(false);
          await confirm(saved).catch(() => { /* no connection: stay on the saved data */ });
        } else {
          setLoading(false);
          await confirmFromNothing();
        }
      } finally {
        setLoading(false);
      }
    })();
    return () => setUnauthorizedHandler(null);
    // Runs once at launch; the helpers above only touch state setters and the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (email: string, password: string) => {
    turn.current++;
    const r = await api<{ token: string; user: User }>('/auth/login', { body: { email: email.trim(), password } });
    await saveToken(r.token);
    prefetch(mainPaths(r.user)); // starts while the settings load, so the first screen has less to wait for
    const settings = await fetchSettings();
    applySettings(settings);
    startSession(r.user, settings);
    setUser(r.user);
  };

  const logout = async () => {
    turn.current++;
    await saveToken(null);
    await clearStore();
    setConfirming(null);
    setUser(null);
  };

  return (
    <Ctx.Provider value={{ user, loading, confirming, retry: () => { confirmFromNothing(); }, login, logout }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);

/** Admins and accountants get whole-portfolio figures; shareholders get their own share. */
export const isStaff = (user: User | null | undefined) => user?.role === 'admin' || user?.role === 'accountant';
