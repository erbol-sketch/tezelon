/** Типы mock-данных (интерфейс до подключения API). Реальные типы — в types/domain.ts. */

export type AdType = "virtual_paper" | "graffiti" | "photo";
export type SurfaceType = "wall" | "pole" | "bus_stop" | "building" | "other";
export type MarkerColor = "neutral" | "green" | "orange" | "red";
export type CategoryIcon = "wrench" | "briefcase" | "home" | "tag" | "book" | "car" | "dots";

export interface Category {
  _id: string;
  name: string;
  slug: string;
  icon: CategoryIcon;
}

export interface Surface {
  _id: string;
  name: string;
  address: string;
  surfaceType: SurfaceType;
  maxAdvertisements: number;
  activeAdvertisementsCount: number;
  /** Позиция на иллюстрации карты, % от ширины/высоты (временно, вместо координат). */
  mapPosition: { x: number; y: number };
}

export interface Advertisement {
  _id: string;
  title: string;
  description: string;
  type: AdType;
  categorySlug: string;
  surfaceId: string;
  author: string;
  activatedAt: string;
  expiresAt: string;
  /** Расстояние от пользователя, м (mock) */
  distanceMeters: number;
  gpsVerified: boolean;
}
