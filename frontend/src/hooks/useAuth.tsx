"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { tokenStore } from "@/lib/auth/tokenStore";
import * as authApi from "@/services/auth.service";
import type { User } from "@/types/domain";

type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: authApi.RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Состояние входа. Источник истины — токен в tokenStore: при 401 apiFetch удаляет
 * токен, и все компоненты сразу видят статус «anonymous» (истёкший или отозванный JWT).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore(tokenStore.subscribe, tokenStore.get, () => null);
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);

  useEffect(() => {
    if (!token || session?.token === token) return;
    let active = true;
    authApi.getMe().then(
      (user) => active && setSession({ token, user }),
      () => {
        // 401 уже очистил токен в apiFetch; сеть недоступна — оставляем токен, повторим позже
      },
    );
    return () => {
      active = false;
    };
  }, [token, session?.token]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await authApi.login(email, password);
    setSession({ token: r.token, user: r.user });
    tokenStore.set(r.token);
  }, []);

  const register = useCallback(async (input: authApi.RegisterInput) => {
    const r = await authApi.register(input);
    setSession({ token: r.token, user: r.user });
    tokenStore.set(r.token);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      tokenStore.clear();
      setSession(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const user = token && session?.token === token ? session.user : null;
    const status: AuthStatus = !token ? "anonymous" : user ? "authenticated" : "loading";
    return { status, user, login, register, logout };
  }, [token, session, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
