"use client";

import { useSyncExternalStore } from "react";
import { readLang, subscribeLang } from "@/lib/lang";
import { createI18n, type I18n, type MessageKey, type Params } from "./shared";

// Разметка сервера и первый рендер в браузере совпадают: русский язык и время UTC. Сразу после — язык и часовой пояс пользователя
const SERVER = createI18n("ru", { utc: true });
const CLIENT = { ru: createI18n("ru"), en: createI18n("en"), uz: createI18n("uz") };

/** Переводы и форматы текущего языка. Компонент перерисовывается при смене языка в настройках. */
export const useI18n = (): I18n => useSyncExternalStore(subscribeLang, () => CLIENT[readLang()], () => SERVER);

/** Текст из словаря для серверных компонентов, где хуки недоступны. */
export function T({ k, params }: { k: MessageKey; params?: Params }) {
  return <>{useI18n().t(k, params)}</>;
}
