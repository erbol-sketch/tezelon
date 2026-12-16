import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Динамическая часть конфигурации поверх app.json.
 * Ключ Google Maps для Android не хранится в репозитории: он задаётся переменной
 * окружения GOOGLE_MAPS_ANDROID_API_KEY (локально — .env, в облаке — EAS Environment Variables).
 * Без ключа карта на Android не показывается (экран карты сообщает об этом), iOS использует Apple Maps без ключа.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  return {
    ...(config as ExpoConfig),
    android: {
      ...config.android,
      ...(mapsKey ? { config: { ...config.android?.config, googleMaps: { apiKey: mapsKey } } } : {}),
    },
    extra: {
      ...config.extra,
      androidMapsEnabled: Boolean(mapsKey),
    },
  };
};
