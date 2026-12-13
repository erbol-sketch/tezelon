/** Геолокация браузера (Promise-обёртка) с понятными сообщениями об ошибках. */
export class GeoError extends Error {}

export const getPosition = (): Promise<GeolocationPosition> =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new GeoError("Браузер не поддерживает геолокацию."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) =>
        reject(
          new GeoError(
            e.code === e.PERMISSION_DENIED
              ? "Доступ к геолокации запрещён. Разрешите его в настройках браузера."
              : e.code === e.TIMEOUT
                ? "Не удалось определить местоположение вовремя. Попробуйте на открытом месте."
                : "Местоположение недоступно.",
          ),
        ),
      // свежие координаты высокой точности: кэшированная позиция не подходит для проверки присутствия
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  });
