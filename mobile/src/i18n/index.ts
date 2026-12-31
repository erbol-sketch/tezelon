import { useLang } from "@/lib/preferences";
import { createI18n, type I18n, type Lang } from "./shared";

export * from "./shared";

const cache: Partial<Record<Lang, I18n>> = {};

/** Переводы и форматы текущего языка. Компонент перерисовывается при смене языка в настройках. */
export function useI18n(): I18n {
  const lang = useLang();
  return (cache[lang] ??= createI18n(lang));
}
