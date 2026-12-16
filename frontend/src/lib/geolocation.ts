import { LocalizedError } from "@/i18n/shared";

/** Геолокация браузера (Promise-обёртка) с понятными сообщениями об ошибках. */
export class GeoError extends LocalizedError {}

export const getPosition = (): Promise<GeolocationPosition> =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new GeoError("geo.noBrowser"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) =>
        reject(
          new GeoError(
            e.code === e.PERMISSION_DENIED
              ? "geo.denied"
              : e.code === e.TIMEOUT
                ? "geo.timeout"
                : "geo.unavailable",
          ),
        ),
      // свежие координаты высокой точности: кэшированная позиция не подходит для проверки присутствия
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  });
