import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getStoredSession, saveClientCredentials, saveSession, setUnauthorizedHandler } from '../api';
import type { Session, User } from '../types';

interface SessionContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (name: string, email: string, phone: string, pass: string) => Promise<void>;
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

    if (session) {
      api.me()
        .then((res) => {
          setSession((prev) => {
            if (!prev) return null;
            const updated = { ...prev, user: res.user };
            saveSession(updated);
            return updated;
          });
        })
        .catch(() => {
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
    saveClientCredentials({
      name: res.user.name,
      email: res.user.email,
      phone: res.user.phone ?? undefined,
      password: pass,
    });
    setSession(res);
  };

  const register = async (name: string, email: string, phone: string, pass: string) => {
    const res = await api.register(name, email, phone, pass);
    saveSession(res);
    saveClientCredentials({
      name: res.user.name,
      email: res.user.email,
      phone: res.user.phone ?? phone,
      password: pass,
    });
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
