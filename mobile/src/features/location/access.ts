import * as Location from "expo-location";

/**
 * Доступ к геолокации ОС:
 * - ok       — разрешены точные координаты, службы включены;
 * - limited  — разрешено только приблизительное местоположение (Android «Примерное», iOS без «Точной геопозиции»);
 * - denied   — доступ запрещён;
 * - disabled — геолокация выключена в системе.
 */
export type LocationAccess = { state: "ok" | "limited" | "denied" | "disabled"; canAskAgain: boolean };

const isLimited = (p: Location.LocationPermissionResponse) => p.android?.accuracy === "coarse" || p.ios?.accuracy === "reduced";

/** ask — показать системный запрос, если разрешения ещё нет (Android: и если разрешено только «Примерное»). */
export async function getLocationAccess(ask: boolean): Promise<LocationAccess> {
  let p = await Location.getForegroundPermissionsAsync();
  if (ask && p.canAskAgain && (!p.granted || p.android?.accuracy === "coarse")) p = await Location.requestForegroundPermissionsAsync();
  const canAskAgain = p.canAskAgain;
  if (!p.granted) return { state: "denied", canAskAgain };
  if (!(await Location.hasServicesEnabledAsync())) return { state: "disabled", canAskAgain };
  return { state: isLimited(p) ? "limited" : "ok", canAskAgain };
}

/** Android: системное окно «Включить геолокацию». На iOS такого окна нет — включить можно только в настройках. */
export const askToEnableLocation = () => Location.enableNetworkProviderAsync().catch(() => undefined);
