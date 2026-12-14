/**
 * Тема интерфейса: светлая, тёмная или как в системе.
 * Выбор хранится в localStorage; до отрисовки его применяет THEME_INIT_SCRIPT в <head> (без мигания),
 * дальше — setTheme. Текущее значение читается через useSyncExternalStore (useTheme).
 */
export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "tezelon-theme";
const DEFAULT_THEME: ThemeChoice = "light";
// Цвет строки состояния = фон страницы (canvas): шапка сливается с фоном
const THEME_COLOR = { light: "#f2f8f4", dark: "#0e1311" } as const;

const isChoice = (v: unknown): v is ThemeChoice => v === "light" || v === "dark" || v === "system";

/** Выполняется в <head> до первой отрисовки: ставит data-theme на <html>. Держать в синхроне с applyTheme. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark"&&t!=="system")t=${JSON.stringify(DEFAULT_THEME)};var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=d?"dark":"light";var e=document.documentElement;e.dataset.theme=r;e.style.colorScheme=r;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",d?${JSON.stringify(THEME_COLOR.dark)}:${JSON.stringify(THEME_COLOR.light)});}catch(_){}})();`;

const listeners = new Set<() => void>();

export const readTheme = (): ThemeChoice => {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return isChoice(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
};

const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

export function applyTheme(choice: ThemeChoice) {
  const resolved = choice === "dark" || (choice === "system" && systemDark()) ? "dark" : "light";
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[resolved]);
}

export function setTheme(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // приватный режим: тема действует до перезагрузки
  }
  applyTheme(choice);
  listeners.forEach((l) => l());
}

/** Подписка для useSyncExternalStore: смена темы в этой вкладке, в другой вкладке и системной темы. */
export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    applyTheme(readTheme());
    listener();
  };
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  const onSystem = () => {
    if (readTheme() === "system") applyTheme("system");
  };
  window.addEventListener("storage", onStorage);
  media?.addEventListener("change", onSystem);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener("change", onSystem);
  };
}
