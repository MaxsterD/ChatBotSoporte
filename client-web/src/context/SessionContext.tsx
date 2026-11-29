import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getStoredSession, saveSession, setUnauthorizedHandler } from '../api';
import type { Session, User } from '../types';

interface SessionContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (name: string, email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextType>({
  session: null,
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => getStoredSession());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(null);
    });

    // Validar token activo con /auth/me
    if (session) {
      api.me()
        .then((res) => {
          setSession((prev) => (prev ? { ...prev, user: res.user } : null));
        })
        .catch(() => {
          // Token ya no es válido
          setSession(null);
          saveSession(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, pass: string) => {
    const res = await api.login(email, pass);
    saveSession(res);
    setSession(res);
  };

  const register = async (name: string, email: string, pass: string) => {
    const res = await api.register(name, email, pass);
    saveSession(res);
    setSession(res);
  };

  const logout = async () => {
    try {
      if (session?.refreshToken) {
        await api.logout(session.refreshToken);
      }
    } catch {}
    saveSession(null);
    setSession(null);
  };

  return (
    <SessionContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
