/**
 * Обёртки над существующими endpoint backend TezElon (/api/v1). Новых endpoint нет:
 * контракты совпадают с теми, что использует сайт (frontend/src/services).
 */
import type { PageMeta } from "@/types/api";
import type {
  AdType,
  Advertisement,
  AppNotification,
  AuthResult,
  Category,
  MapLocation,
  PublicationSession,
  UploadResult,
  User,
} from "@/types/domain";
import type { ReportReason } from "@/i18n/shared/report";
import { apiFetch } from "./client";

export interface Paged<T> {
  items: T[];
  meta?: PageMeta;
}

// ───────────── Авторизация и профиль ─────────────

export interface RegisterInput {
  name: string;
  username: string;
  email: string;
  password: string;
  phone?: string;
}

export const login = async (email: string, password: string) =>
  (await apiFetch<AuthResult>("/auth/login", { method: "POST", body: { email, password }, anonymous: true })).data;

export const register = async (input: RegisterInput) =>
  (await apiFetch<AuthResult>("/auth/register", { method: "POST", body: input, anonymous: true })).data;

export const getMe = async () => (await apiFetch<User>("/auth/me")).data;

/** POST /auth/logout — отзывает все выданные пользователю токены. */
export const logout = async () => {
  await apiFetch<null>("/auth/logout", { method: "POST" });
};

export const updateProfile = async (input: { name?: string; phone?: string }) =>
  (await apiFetch<User>("/users/me", { method: "PATCH", body: input })).data;

/** PATCH /users/me/password — завершает остальные сессии и выдаёт новый токен. */
export const changePassword = async (currentPassword: string, newPassword: string) =>
  (await apiFetch<{ user: User; token: string }>("/users/me/password", { method: "PATCH", body: { currentPassword, newPassword } })).data;

// ───────────── Объявления ─────────────

export interface AdFilters {
  q?: string;
  categoryId?: string;
  type?: AdType | "";
  sort?: "newest" | "oldest" | "expiring";
  page?: number;
  limit?: number;
}

export const listAdvertisements = async (filters: AdFilters = {}, signal?: AbortSignal): Promise<Paged<Advertisement>> => {
  const r = await apiFetch<Advertisement[]>("/advertisements", { query: { ...filters }, signal });
  return { items: r.data, meta: r.meta };
};

export const getAdvertisement = async (id: string, signal?: AbortSignal) => (await apiFetch<Advertisement>(`/advertisements/${id}`, { signal })).data;

/** POST /reports — жалоба на опубликованное чужое объявление (одна от пользователя). */
export const createReport = async (input: { advertisementId: string; reason: ReportReason; description?: string }) =>
  (await apiFetch<{ _id: string; status: string }>("/reports", { method: "POST", body: input })).data;

export const listMyAdvertisements = async (page = 1, status?: Advertisement["status"]): Promise<Paged<Advertisement>> => {
  const r = await apiFetch<Advertisement[]>("/users/me/advertisements", { query: { page, limit: 50, status } });
  return { items: r.data, meta: r.meta };
};

export interface CreateAdvertisementInput {
  publicationSessionId: string;
  title: string;
  description?: string;
  categoryId: string;
  type: AdType;
  durationDays?: number;
}

/** POST /advertisements — финальный шаг сессии публикации; объявление уходит на ручную модерацию. */
export const createAdvertisement = async (input: CreateAdvertisementInput) =>
  (await apiFetch<Advertisement>("/advertisements", { method: "POST", body: input })).data;

let categoriesCache: Promise<Category[]> | null = null;
export const getCategories = () => {
  categoriesCache ??= apiFetch<Category[]>("/categories")
    .then((r) => r.data)
    .catch((e) => {
      categoriesCache = null;
      throw e;
    });
  return categoriesCache;
};

// ───────────── Карта и группы ─────────────

/** bbox "minLng,minLat,maxLng,maxLat" — видимая область карты. */
export const getMapLocations = async (filters: { categoryId?: string; type?: AdType | ""; bbox?: string } = {}, signal?: AbortSignal) =>
  (await apiFetch<MapLocation[]>("/map/advertisements", { query: filters, signal })).data;

// ───────────── Уведомления ─────────────

export const listNotifications = async (page = 1, limit = 20) => {
  const r = await apiFetch<AppNotification[]>("/notifications", { query: { page, limit } });
  return { items: r.data, meta: r.meta as (PageMeta & { unreadCount?: number }) | undefined };
};

export const getUnreadCount = async () => (await apiFetch<{ count: number }>("/notifications/unread-count")).data.count;

export const markNotificationRead = async (id: string) =>
  (await apiFetch<AppNotification>(`/notifications/${id}/read`, { method: "PATCH" })).data;

export const markAllNotificationsRead = async () =>
  (await apiFetch<{ updated: number }>("/notifications/read-all", { method: "PATCH" })).data;

// ───────────── Публикация (PublicationSession) ─────────────

/** POST /publications без locationId — публикация в динамическую группу по точке снимка. */
export const startPublication = async () => (await apiFetch<PublicationSession>("/publications", { method: "POST", body: {} })).data;

export const cancelPublication = async (id: string) => {
  await apiFetch<null>(`/publications/${id}`, { method: "DELETE" });
};

export interface CaptureMetadata {
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracy: number;
}

/**
 * POST /upload/image, purpose=capture — снимок, сделанный камерой приложения, + GPS.
 * Backend проверяет точность GPS и время съёмки ДО загрузки в Cloudinary.
 * captureMethod — единственное допустимое значение backend: снимок сделан в приложении.
 */
export const uploadCapture = async (sessionId: string, fileUri: string, meta: CaptureMetadata) => {
  const form = new FormData();
  form.append("publicationSessionId", sessionId);
  form.append("purpose", "capture");
  form.append("capturedAt", meta.capturedAt);
  form.append("latitude", String(meta.latitude));
  form.append("longitude", String(meta.longitude));
  form.append("accuracy", String(meta.accuracy));
  form.append("captureMethod", "in_app_camera");
  // React Native FormData принимает файл как { uri, name, type }
  form.append("image", { uri: fileUri, name: "capture.jpg", type: "image/jpeg" } as unknown as Blob);
  return (await apiFetch<UploadResult>("/upload/image", { method: "POST", body: form, timeoutMs: 120_000 })).data;
};

/** POST /upload/image, purpose=content — изображение самого объявления (формат «Фото»). */
export const uploadContent = async (sessionId: string, fileUri: string, mimeType = "image/jpeg") => {
  const form = new FormData();
  form.append("publicationSessionId", sessionId);
  form.append("purpose", "content");
  form.append("image", { uri: fileUri, name: mimeType === "image/png" ? "content.png" : "content.jpg", type: mimeType } as unknown as Blob);
  return (await apiFetch<UploadResult>("/upload/image", { method: "POST", body: form, timeoutMs: 120_000 })).data;
};
