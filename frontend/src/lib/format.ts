import type { AdType, MarkerColor } from "@/types/domain";

/** Форматы, доступные для выбора. Старые объявления типа graffiti по-прежнему отображаются, но новые не создаются. */
export const AD_TYPES: AdType[] = ["virtual_paper", "photo"];

/** Те же пороги, что в backend (utils/markerColor.js). */
export const getMarkerColor = (count: number): MarkerColor | null => {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count <= 2) return "neutral";
  if (count <= 5) return "green";
  if (count <= 10) return "orange";
  return "red";
};

/** Дни до истечения относительно фиксированной даты mock-данных (без зависимости от текущего времени). */
export const daysBetween = (from: string, to: string) => Math.max(0, Math.ceil((Date.parse(to) - Date.parse(from)) / 86_400_000));

/** Сколько полных дней осталось до даты (по текущему времени). */
export const daysLeft = (iso: string | null | undefined) => (iso ? daysBetween(new Date().toISOString(), iso) : null);
