import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import { DEFAULT_LANG, DEFAULT_THEME, isLang, isThemeChoice, type Lang, LANG_STORAGE_KEY, type ThemeChoice, THEME_STORAGE_KEY } from "@/i18n/shared";

/**
 * Тема и язык приложения. Выбор хранится в AsyncStorage и читается один раз до скрытия заставки,
 * дальше живёт в памяти: смена сразу перерисовывает все экраны, навигация и введённые данные сохраняются.
 * Ключи, варианты и значения по умолчанию — общие с сайтом (i18n/shared).
 */
let theme: ThemeChoice = DEFAULT_THEME;
let lang: Lang = DEFAULT_LANG;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Системная тема могла измениться, пока приложение открыто
  const system = Appearance.addChangeListener(listener);
  return () => {
    listeners.delete(listener);
    system.remove();
  };
};

/** Клавиатура, диалоги и другие системные элементы следуют той же теме, что и приложение. */
const applyToSystemUi = () => Appearance.setColorScheme(theme === "system" ? "auto" : theme);

export async function loadPreferences() {
  try {
    const [savedTheme, savedLang] = await Promise.all([AsyncStorage.getItem(THEME_STORAGE_KEY), AsyncStorage.getItem(LANG_STORAGE_KEY)]);
    if (isThemeChoice(savedTheme)) theme = savedTheme;
    if (isLang(savedLang)) lang = savedLang;
  } catch {
    // хранилище недоступно — остаются значения по умолчанию
  }
  if (theme !== "system") applyToSystemUi();
  notify();
}

export function setThemeChoice(next: ThemeChoice) {
  theme = next;
  applyToSystemUi();
  notify();
  AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => undefined);
}

export function setLang(next: Lang) {
  lang = next;
  notify();
  AsyncStorage.setItem(LANG_STORAGE_KEY, next).catch(() => undefined);
}

const getScheme = (): "light" | "dark" => (theme === "system" ? (Appearance.getColorScheme() === "dark" ? "dark" : "light") : theme);

export const useThemeChoice = () => useSyncExternalStore(subscribe, () => theme);
export const useScheme = () => useSyncExternalStore(subscribe, getScheme);
export const useLang = () => useSyncExternalStore(subscribe, () => lang);
