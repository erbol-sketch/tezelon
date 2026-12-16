/**
 * Адрес существующего backend TezElon. Это публичный URL, не секрет.
 * Переопределяется через EXPO_PUBLIC_API_URL (например, локальный backend при разработке).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://tezelon-backend.onrender.com/api/v1").replace(/\/+$/, "");

/** Сайт — для ссылок «Поделиться» и разделов, которых пока нет в приложении. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? "https://tezelon-eight.vercel.app").replace(/\/+$/, "");

/** Те же ограничения, что на backend (config/env.js: groups.maxGpsAccuracyMeters). */
export const MAX_GPS_ACCURACY_METERS = 10;

/** Максимальное расстояние от камеры до стены для AR-размещения. */
export const MAX_WALL_DISTANCE_METERS = 1;

export const SUPPORT_PHONE = "+998873215758";
export const SUPPORT_PHONE_LABEL = "+998 87 321 57 58";
export const SUPPORT_TELEGRAM = "https://t.me/tezellon";
