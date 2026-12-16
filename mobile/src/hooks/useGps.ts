import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { MAX_GPS_ACCURACY_METERS } from "@/lib/config";

/**
 * Настоящая геолокация ОС (GPS / ГЛОНАСС / Wi-Fi) через expo-location.
 *
 * Состояния:
 * - checking      — проверяем разрешение и службы;
 * - denied        — пользователь запретил доступ (можно открыть настройки);
 * - disabled      — геолокация выключена в системе;
 * - searching     — ждём координаты;
 * - weak          — координаты есть, но точность хуже допустимой (backend требует ≤ 10 м);
 * - ready         — координаты достаточной точности;
 * - error         — иная ошибка ОС.
 *
 * Пока экран активен, координаты обновляются непрерывно (watchPositionAsync).
 * При уходе в фон подписка снимается, при возвращении — проверка повторяется.
 * Координаты нигде не подменяются: только то, что вернула ОС.
 */
export type GpsStatus = "checking" | "denied" | "disabled" | "searching" | "weak" | "ready" | "error";

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  /** Время измерения от ОС, мс */
  timestamp: number;
  /** Android: признак фиктивного местоположения (mock provider) */
  mocked?: boolean;
}

/** Фикс старше этого не считается актуальным для съёмки. */
const MAX_FIX_AGE_MS = 15_000;

export function useGps(active: boolean) {
  const [status, setStatus] = useState<GpsStatus>("checking");
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [canAskAgain, setCanAskAgain] = useState(true);
  const subRef = useRef<Location.LocationSubscription | null>(null);
  const [attempt, setAttempt] = useState(0);

  const stop = () => {
    subRef.current?.remove();
    subRef.current = null;
  };

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    (async () => {
      setStatus("checking");
      try {
        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        setCanAskAgain(perm.canAskAgain);
        if (!perm.granted) return setStatus("denied");

        if (!(await Location.hasServicesEnabledAsync())) {
          if (!cancelled) setStatus("disabled");
          return;
        }
        if (cancelled) return;
        setStatus("searching");

        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: true },
          (p) => {
            const next: GpsFix = {
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              accuracy: p.coords.accuracy ?? Number.POSITIVE_INFINITY,
              timestamp: p.timestamp,
              mocked: p.mocked,
            };
            setFix(next);
            setStatus(next.accuracy <= MAX_GPS_ACCURACY_METERS ? "ready" : "weak");
          },
          () => setStatus("error"),
        );
        if (cancelled) sub.remove();
        else subRef.current = sub;
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      stop();
    };
  }, [active, attempt]);

  // Возвращение из фона (например, из настроек): повторяем проверку разрешения и служб
  useEffect(() => {
    if (!active) return;
    let prev: string = AppState.currentState ?? "active";
    const sub = AppState.addEventListener("change", (s) => {
      if (prev.match(/inactive|background/) && s === "active") setAttempt((a) => a + 1);
      prev = s;
    });
    return () => sub.remove();
  }, [active]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  /** Актуальный фикс с нужной точностью на момент съёмки, иначе null. */
  const currentFix = useCallback((): GpsFix | null => {
    if (!fix) return null;
    if (fix.accuracy > MAX_GPS_ACCURACY_METERS) return null;
    if (Date.now() - fix.timestamp > MAX_FIX_AGE_MS) return null;
    return fix;
  }, [fix]);

  return { status, fix, canAskAgain, retry, currentFix };
}

export const GPS_MESSAGES: Record<GpsStatus, string> = {
  checking: "Проверяем доступ к геолокации…",
  denied: "Нет доступа к геолокации. Разрешите его, чтобы разместить объявление.",
  disabled: "Геолокация выключена. Включите её в настройках телефона.",
  searching: "Определяем местоположение…",
  weak: `GPS недостаточно точный. Выйдите на открытое место — нужна точность до ${MAX_GPS_ACCURACY_METERS} м.`,
  ready: "Местоположение определено",
  error: "Не удалось получить местоположение. Попробуйте ещё раз.",
};
