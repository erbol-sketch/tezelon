import type { AdType, MarkerColor, SurfaceType } from "@/types/domain";

export const AD_TYPE_LABEL: Record<AdType, string> = {
  virtual_paper: "Листовка",
  graffiti: "Граффити",
  photo: "Фото",
};

export const SURFACE_TYPE_LABEL: Record<SurfaceType, string> = {
  wall: "Стена",
  pole: "Столб",
  bus_stop: "Остановка",
  building: "Фасад здания",
  other: "Другое",
};

/** Те же пороги, что в backend (utils/markerColor.js). */
export const getMarkerColor = (count: number): MarkerColor | null => {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count <= 2) return "neutral";
  if (count <= 5) return "green";
  if (count <= 10) return "orange";
  return "red";
};

export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1).replace(".", ",")} км`);

const plural = (n: number, [one, few, many]: [string, string, string]) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

export const pluralize = (n: number, forms: [string, string, string]) => `${n} ${plural(n, forms)}`;

/** Дни до истечения относительно фиксированной даты mock-данных (без зависимости от текущего времени). */
export const daysBetween = (from: string, to: string) => Math.max(0, Math.ceil((Date.parse(to) - Date.parse(from)) / 86_400_000));

/** Сколько полных дней осталось до даты (по текущему времени). */
export const daysLeft = (iso: string | null | undefined) => (iso ? daysBetween(new Date().toISOString(), iso) : null);

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(new Date(iso));
