"use client";

import { useEffect } from "react";
import { readLang } from "@/lib/lang";
import { useI18n } from "./index";
import { LANGUAGES, type MessageKey, translate } from "./shared";

/** Заголовки вкладки задаёт сервер (metadata) на русском — здесь они переводятся на выбранный язык. */
const TITLES: MessageKey[] = [
  "title.site", "title.ad", "title.map", "title.editProfile", "nav.favorites", "nav.profile", "notifications.title", "profile.myAds", "profile.security",
  "settings.title", "common.postAd", "admin.title", "admin.short", "admin.overview", "admin.moderation", "admin.reports", "admin.locations", "admin.users", "admin.broadcast",
];
const KEY_BY_TEXT = new Map(TITLES.flatMap((key) => LANGUAGES.map((l) => [translate(l.code, key), key] as const)));
const SEPARATOR = " · ";

const translateTitle = () => {
  const lang = readLang();
  const title = document.title
    .split(SEPARATOR)
    .map((part) => {
      const key = KEY_BY_TEXT.get(part);
      return key ? translate(lang, key) : part;
    })
    .join(SEPARATOR);
  if (title !== document.title) document.title = title;
};

/** Держит <html lang> и заголовок вкладки в выбранном языке и показывает страницу, когда она переведена (см. lib/lang.ts). */
export function DocumentLanguage() {
  const { lang } = useI18n();

  useEffect(() => {
    const root = document.documentElement;
    root.lang = readLang();
    if (lang === readLang()) root.removeAttribute("data-lang-pending");
    translateTitle();
  }, [lang]);

  // Next меняет <title> при переходах между страницами
  useEffect(() => {
    const observer = new MutationObserver(translateTitle);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

  return null;
}
