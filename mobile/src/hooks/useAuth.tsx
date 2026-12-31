import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/api/client";
import * as api from "@/api/services";
import { tokenStore } from "@/api/tokenStore";
import type { User } from "@/types/domain";

type Status = "loading" | "guest" | "authenticated";

interface AuthState {
  status: Status;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: api.RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
  /** Смена пароля: backend выдаёт новый токен, старые сессии завершаются. */
  replaceToken: (token: string, user: User) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);

  // Восстановление сессии: токен из защищённого хранилища → /auth/me
  useEffect(() => {
    let active = true;
    tokenStore.load().then(async (token) => {
      if (!token) {
        if (active) setStatus("guest");
        return;
      }
      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me);
        setStatus("authenticated");
      } catch (e) {
        if (!active) return;
        // Нет сети — не выкидываем пользователя: токен остаётся, профиль загрузится позже.
        if (e instanceof ApiError && e.status === 0) {
          setStatus("authenticated");
          return;
        }
        await tokenStore.clear();
        setStatus("guest");
      }
    });
    const off = tokenStore.onCleared(() => {
      setUser(null);
      setStatus("guest");
    });
    return () => {
      active = false;
      off();
    };
  }, []);

  const apply = useCallback(async (token: string, me: User) => {
    await tokenStore.set(token);
    setUser(me);
    setStatus("authenticated");
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      login: async (email, password) => {
        const r = await api.login(email.trim(), password);
        await apply(r.token, r.user);
      },
      register: async (input) => {
        const r = await api.register(input);
        await apply(r.token, r.user);
      },
      logout: async () => {
        try {
          await api.logout();
        } catch {
          // токен всё равно удаляем локально
        }
        await tokenStore.clear();
        setUser(null);
        setStatus("guest");
      },
      updateUser: setUser,
      replaceToken: apply,
    }),
    [status, user, apply],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth вне AuthProvider");
  return ctx;
}
