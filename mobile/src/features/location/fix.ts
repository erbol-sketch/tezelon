/**
 * Оценка координат от ОС: возраст и точность. Чистые функции без expo-location — проверяются unit-тестами.
 * Координаты здесь не изменяются и не «улучшаются»: плохой фикс остаётся плохим.
 */
export interface GpsFix {
  latitude: number;
  longitude: number;
  /** Радиус погрешности, м. Infinity — ОС не сообщила точность */
  accuracy: number;
  /** Время измерения от ОС, мс */
  timestamp: number;
  /** Признак фиктивного местоположения (mock provider) */
  mocked?: boolean;
}

/** Фикс старше этого не считается текущим местоположением. */
export const MAX_FIX_AGE_MS = 15_000;

interface RawPosition {
  coords: { latitude: number; longitude: number; accuracy: number | null };
  timestamp: number;
  mocked?: boolean;
}

/** Отрицательная точность на iOS означает, что координаты недействительны. */
export const toFix = (p: RawPosition): GpsFix => ({
  latitude: p.coords.latitude,
  longitude: p.coords.longitude,
  accuracy: p.coords.accuracy !== null && p.coords.accuracy >= 0 ? p.coords.accuracy : Number.POSITIVE_INFINITY,
  timestamp: p.timestamp,
  mocked: p.mocked,
});

export const isFresh = (fix: GpsFix, now: number) => now - fix.timestamp <= MAX_FIX_AGE_MS;

/** searching — координаты устарели, weak — точность хуже допустимой, ready — можно использовать. */
export const rateFix = (fix: GpsFix, now: number, maxAccuracy: number): "searching" | "weak" | "ready" =>
  !isFresh(fix, now) ? "searching" : fix.accuracy <= maxAccuracy ? "ready" : "weak";

/** Более точный из двух фиксов; устаревший всегда уступает свежему. */
export const betterFix = (a: GpsFix | null, b: GpsFix, now: number): GpsFix => (a && isFresh(a, now) && a.accuracy <= b.accuracy ? a : b);

const METERS_PER_DEGREE = 111_320;

/** Размер области карты (°), в которой круг погрешности помещается целиком. */
export const deltaFor = (accuracy: number, min: number) => Math.max(min, Math.min(0.3, (accuracy * 4) / METERS_PER_DEGREE));
