/** Адрес backend API. Задаётся в .env.local (см. .env.example). */
/**
 * Dynamic Ad Groups: значения по умолчанию backend (GROUP_RADIUS_METERS, GROUP_MAX_GPS_ACCURACY_METERS).
 * Нужны только для подсказок в интерфейсе — окончательно проверяет backend.
 */
export const GROUP_RADIUS_METERS = 10;
export const GROUP_MAX_GPS_ACCURACY_METERS = 10;

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api/v1").replace(/\/+$/, "");
