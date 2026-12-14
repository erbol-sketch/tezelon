/** Типы данных backend TezElon (ответы REST API /api/v1). */

export type AdType = "virtual_paper" | "graffiti" | "photo";
export type SurfaceType = "wall" | "pole" | "bus_stop" | "building" | "other";
export type MarkerColor = "neutral" | "green" | "orange" | "red";
export type AdStatus = "pending" | "active" | "rejected" | "deleted" | "expired";
export type ModerationStatus = "pending" | "approved" | "auto_approved" | "rejected" | "auto_rejected";

export interface GeoPoint {
  type: "Point";
  /** [lng, lat] — порядок GeoJSON */
  coordinates: [number, number];
}

export interface Category {
  _id: string;
  name: string;
  slug: string;
  icon?: string;
  description?: string;
}

export interface LocationRef {
  _id: string;
  name: string;
  address?: string;
  coordinates: GeoPoint;
  surfaceType: SurfaceType;
}

export interface Location extends LocationRef {
  /** surface — одобренная поверхность (старые документы без поля); group — группа, созданная пользователями */
  kind?: "surface" | "group";
  /** Только группы в GET /locations/nearby: pending + active, из maxAdvertisements */
  occupiedSlots?: number;
  description?: string;
  maxAdvertisements: number;
  activeAdvertisementsCount?: number;
  availableSlots?: number;
  markerColor?: MarkerColor | null;
  distanceMeters?: number;
}

export interface Author {
  _id: string;
  username: string;
  name: string;
  avatar?: string;
}

export interface Advertisement {
  _id: string;
  title: string;
  description?: string;
  type: AdType;
  imageUrl?: string;
  status: AdStatus;
  moderationStatus: ModerationStatus;
  durationDays: number;
  activatedAt?: string;
  expiresAt: string | null;
  createdAt: string;
  location: LocationRef | null;
  category: Pick<Category, "_id" | "name" | "slug" | "icon"> | null;
  user?: Author | string;
  /** Только в /advertisements/nearby */
  distanceMeters?: number;
  /** Владелец и администратор: причина отклонения */
  moderation?: { reason?: string; reviewedAt?: string };
}

/** Элемент GET /map/advertisements: поверхность с активными объявлениями. */
export interface MapLocation {
  locationId: string;
  name: string;
  address?: string;
  coordinates: GeoPoint;
  surfaceType: SurfaceType;
  maxAdvertisements: number;
  activeAdvertisementsCount: number;
  markerColor: MarkerColor | null;
  previews: Array<{
    _id: string;
    title: string;
    type: AdType;
    imageUrl?: string;
    expiresAt: string;
    category: Pick<Category, "_id" | "name" | "slug" | "icon"> | null;
  }>;
}

export interface User {
  _id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  avatar?: string;
  role: "user" | "admin";
  reputationScore: number;
  createdAt: string;
}

export interface AppNotification {
  _id: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationBroadcast {
  _id: string;
  title: string;
  message: string;
  status: "sending" | "completed" | "failed";
  recipientsCount: number;
  createdAt: string;
  completedAt?: string;
  createdBy?: { _id: string; name: string; username: string } | string;
}

export interface AuthResult {
  user: User;
  token: string;
}

export interface PublicationVerification {
  passed: boolean;
  level: "none" | "client_reported" | "device_attested";
  distanceMeters?: number;
  failureReasons?: string[];
}

export interface PublicationSession {
  _id: string;
  location: string | LocationRef;
  status: "started" | "verified" | "consumed" | "failed" | "cancelled";
  expiresAt: string;
  captureAttempts?: number;
  verification?: PublicationVerification;
  captureImage?: { url: string };
  contentImage?: { url: string };
}

export interface UploadResult {
  publicationSessionId: string;
  purpose: "capture" | "content";
  imageUrl: string;
  imagePublicId: string;
  sessionStatus: PublicationSession["status"];
  verification?: PublicationVerification;
}
