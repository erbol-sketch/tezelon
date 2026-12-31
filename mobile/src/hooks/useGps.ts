import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { askToEnableLocation, getLocationAccess } from "@/features/location/access";
import { type GpsFix, rateFix, toFix } from "@/features/location/fix";
import { MAX_GPS_ACCURACY_METERS } from "@/lib/config";

/**
 * Настоящая геолокация ОС (GPS / ГЛОНАСС / Wi-Fi) через expo-location для размещения объявления.
 *
 * Состояния:
 * - checking      — проверяем разрешение и службы;
 * - denied        — пользователь запретил доступ (можно открыть настройки);
 * - limited       — разрешено только приблизительное местоположение: нужной точности не будет;
 * - disabled      — геолокация выключена в системе;
 * - searching     — ждём свежие координаты (в том числе после потери сигнала);
 * - weak          — координаты есть, но точность хуже допустимой (backend требует ≤ 10 м);
 * - ready         — свежие координаты достаточной точности;
 * - error         — иная ошибка ОС.
 *
 * Пока active, координаты обновляются непрерывно (watchPositionAsync). Экран снимает active при уходе в фон,
 * поэтому при возвращении разрешение и службы проверяются заново.
 * Координаты нигде не подменяются: только то, что вернула ОС.
 */
export type GpsStatus = "checking" | "denied" | "limited" | "disabled" | "searching" | "weak" | "ready" | "error";

const CHECK_MS = 2_000;
/** ОС молчит дольше этого — подписываемся заново */
const RESTART_MS = 20_000;

export function useGps(active: boolean) {
  const [status, setStatus] = useState<GpsStatus>("checking");
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<GpsFix | null>(null);
  // Системные окна показываем один раз за экран и по кнопке: закрытие окна само возвращает приложение в active
  const mayAsk = useRef(true);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let starting = true;
    let blocked: "denied" | "limited" | "disabled" | null = null;
    let lastEvent = Date.now();
    let sub: Location.LocationSubscription | null = null;

    const rate = () => (latest.current ? rateFix(latest.current, Date.now(), MAX_GPS_ACCURACY_METERS) : "searching");
    const restart = () => {
      if (!cancelled) setAttempt((a) => a + 1);
    };

    (async () => {
      const ask = mayAsk.current;
      mayAsk.current = false;
      try {
        const access = await getLocationAccess(ask);
        if (cancelled) return;
        setCanAskAgain(access.canAskAgain);
        if (access.state !== "ok") {
          blocked = access.state;
          return setStatus(access.state);
        }
        setStatus(rate());

        const next = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: ask },
          (p) => {
            if (cancelled) return;
            lastEvent = Date.now();
            latest.current = toFix(p);
            setFix(latest.current);
            setStatus(rate());
          },
          () => {
            // Кратковременная ошибка не отменяет ещё свежие координаты
            if (!cancelled && rate() === "searching") setStatus("error");
          },
        );
        if (cancelled) next.remove();
        else sub = next;
      } catch {
        if (!cancelled) setStatus("error");
      } finally {
        starting = false;
      }
    })();

    // Потеря сигнала и выключение геолокации приходят не событием, а тишиной
    const timer = setInterval(() => {
      if (starting || blocked === "denied" || blocked === "limited") return;
      if (blocked === "disabled") {
        Location.hasServicesEnabledAsync()
          .then((on) => on && restart())
          .catch(() => undefined);
        return;
      }
      if (rate() === "searching") setStatus((s) => (s === "error" ? s : "searching"));
      if (Date.now() - lastEvent > RESTART_MS) restart();
    }, CHECK_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      sub?.remove();
    };
  }, [active, attempt]);

  const retry = useCallback(async () => {
    mayAsk.current = true;
    if (status === "disabled") await askToEnableLocation();
    setAttempt((a) => a + 1);
  }, [status]);

  /** Актуальный фикс с нужной точностью на момент вызова, иначе null. Вызывать из обработчиков, не при отрисовке. */
  const currentFix = useCallback((): GpsFix | null => {
    const f = latest.current;
    return f && rateFix(f, Date.now(), MAX_GPS_ACCURACY_METERS) === "ready" ? f : null;
  }, []);

  return { status, fix, canAskAgain, retry, currentFix };
}
