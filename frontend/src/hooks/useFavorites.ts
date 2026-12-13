"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Избранное (mock): id объявлений в localStorage этого браузера.
 * Когда появится авторизация, хранилище заменится API, интерфейс хука останется тем же.
 */
const KEY = "tezelon:favorites";
const EMPTY: readonly string[] = [];
const listeners = new Set<() => void>();
let cacheRaw: string | null = null;
let cacheValue: readonly string[] = EMPTY;

const read = (): readonly string[] => {
  const raw = window.localStorage.getItem(KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      cacheValue = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : EMPTY;
    } catch {
      cacheValue = EMPTY;
    }
  }
  return cacheValue;
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage); // синхронизация между вкладками
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
};

export function useFavorites() {
  const ids = useSyncExternalStore(subscribe, read, () => EMPTY);

  const toggle = useCallback((id: string) => {
    const current = read();
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    window.localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((l) => l());
  }, []);

  return { ids, isFavorite: (id: string) => ids.includes(id), toggle };
}
