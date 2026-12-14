"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/useAuth";
import { getUnreadCount } from "@/services/notifications.service";

/**
 * Число непрочитанных уведомлений — общее для колокольчика и страницы уведомлений.
 * Обновляется при входе, раз в минуту, при возврате на вкладку и после отметки «прочитано».
 */
const POLL_MS = 60_000;
let state: { owner: string | null; count: number } = { owner: null, count: 0 };
const listeners = new Set<() => void>();

const setState = (next: typeof state) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

let inflight: Promise<void> | null = null;

/** Перечитать счётчик с сервера (после отметки «прочитано»). */
export const refreshUnreadCount = () => {
  const owner = state.owner;
  if (!owner) return Promise.resolve();
  inflight ??= getUnreadCount()
    .then((count) => {
      if (state.owner === owner) setState({ owner, count });
    })
    .catch(() => undefined) // сеть недоступна — оставляем прежнее значение
    .finally(() => {
      inflight = null;
    });
  return inflight;
};

export function useUnreadNotifications() {
  const { status, user } = useAuth();
  const userId = status === "authenticated" ? (user?._id ?? null) : null;
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);

  useEffect(() => {
    if (state.owner !== userId) setState({ owner: userId, count: 0 });
    if (!userId) return;
    void refreshUnreadCount();
    const timer = window.setInterval(() => void refreshUnreadCount(), POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void refreshUnreadCount();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  return userId && snapshot.owner === userId ? snapshot.count : 0;
}
