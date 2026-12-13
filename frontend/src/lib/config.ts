/** Адрес backend API. Задаётся в .env.local (см. .env.example). */
/**
 * Dynamic Ad Groups: значения по умолчанию backend (GROUP_RADIUS_METERS, GROUP_MAX_GPS_ACCURACY_METERS).
 * Нужны только для подсказок в интерфейсе — окончательно проверяет backend.
 */
export const GROUP_RADIUS_METERS = 10;
export const GROUP_MAX_GPS_ACCURACY_METERS = 10;

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api/v1").replace(/\/+$/, "");

/**
 * AR-размещение листовки (шаг «Размещение»). Только для проверки поверхности на устройстве —
 * backend эти значения не получает.
 * Физический размер листовки — формат A4 (портрет).
 */
export const FLYER_SIZE_METERS = { width: 0.21, height: 0.297 } as const;
/** Дальше этого расстояния до поверхности размещение запрещено: нужно подойти ближе. */
export const AR_MAX_DISTANCE_METERS = 1.5;
/** cos 50°: камера должна смотреть на поверхность не слишком сбоку. */
export const AR_MIN_FACING = 0.64;
