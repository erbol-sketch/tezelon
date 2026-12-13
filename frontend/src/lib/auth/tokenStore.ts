/**
 * Хранение JWT в браузере (localStorage).
 * Backend выдаёт токен в теле ответа /auth/login и /auth/register; httpOnly-cookie
 * он пока не поддерживает (см. Roadmap). Компромисс: токен доступен JS, поэтому
 * в интерфейсе нельзя вставлять непроверенный HTML.
 */
const KEY = "tezelon:token";
const listeners = new Set<() => void>();

const decodeExp = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
};

const notify = () => listeners.forEach((l) => l());

export const tokenStore = {
  /** Токен или null; просроченный токен удаляется сразу (без лишнего запроса с 401). */
  get(): string | null {
    if (typeof window === "undefined") return null;
    const token = window.localStorage.getItem(KEY);
    if (!token) return null;
    const exp = decodeExp(token);
    if (exp !== null && exp <= Date.now()) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return token;
  },
  set(token: string) {
    window.localStorage.setItem(KEY, token);
    notify();
  },
  clear() {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(KEY);
    notify();
  },
  subscribe(cb: () => void) {
    listeners.add(cb);
    const onStorage = (e: StorageEvent) => e.key === KEY && cb();
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  },
};
