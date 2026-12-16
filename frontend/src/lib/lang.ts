import { DEFAULT_LANG, isLang, type Lang, LANG_STORAGE_KEY } from "@/i18n/shared";

/**
 * Язык интерфейса. Выбор хранится в localStorage, как и тема (lib/theme.ts).
 * Сервер всегда отдаёт русскую разметку (язык по умолчанию). Если сохранён другой язык, LANG_INIT_SCRIPT в <head>
 * скрывает страницу до перевода (globals.css, data-lang-pending), чтобы русский текст не мелькал.
 * Подстраховка: через 3 секунды страница показывается в любом случае.
 */
export const LANG_INIT_SCRIPT = `(function(){try{var l=localStorage.getItem(${JSON.stringify(LANG_STORAGE_KEY)});if(l==="en"||l==="uz"){var e=document.documentElement;e.lang=l;e.setAttribute("data-lang-pending","");setTimeout(function(){e.removeAttribute("data-lang-pending")},3000)}}catch(_){}})();`;

const listeners = new Set<() => void>();
let current: Lang | null = null;

const stored = (): Lang => {
  try {
    const v = localStorage.getItem(LANG_STORAGE_KEY);
    return isLang(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
};

export const readLang = (): Lang => (current ??= stored());

export function setLang(lang: Lang) {
  current = lang;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // приватный режим: язык действует до перезагрузки
  }
  listeners.forEach((l) => l());
}

// Один обработчик на всю страницу: язык сменили в другой вкладке
const onStorage = (e: StorageEvent) => {
  if (e.key !== null && e.key !== LANG_STORAGE_KEY) return;
  current = stored();
  listeners.forEach((l) => l());
};

export function subscribeLang(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}
