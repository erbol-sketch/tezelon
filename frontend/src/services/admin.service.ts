import { apiFetch } from "@/lib/api/client";
import type { Advertisement } from "@/types/domain";
import type { Paged } from "./advertisements.service";

/**
 * Панель администратора: существующие маршруты backend /api/v1/admin/* (protect + adminOnly).
 * Права проверяет backend; интерфейс только скрывает недоступное.
 */

/** Объявление в очереди модерации: автор, место и категория раскрыты, есть метаданные снимка. */
export interface PendingAdvertisement extends Omit<Advertisement, "user" | "location"> {
  user: { _id: string; username: string; name: string; email?: string; reputationScore?: number; isBlocked?: boolean } | null;
  location: { _id: string; name: string; address?: string; surfaceType?: string } | null;
  captureImage?: { url: string };
  captureMetadata?: { capturedAt: string; latitude: number; longitude: number; accuracy: number; distanceMeters?: number; verificationLevel?: string };
  autoModeration?: { verdict: "SAFE" | "REVIEW" | "REJECT"; reasons?: string[]; matchedTerms?: string[]; checkedAt?: string };
  reportsCount?: number;
}

export const REPORT_STATUSES = ["pending", "reviewed", "resolved", "rejected"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type ReportReason = "spam" | "fraud" | "offensive" | "illegal" | "misleading" | "wrong_location" | "other";

export interface Report {
  _id: string;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  resolutionNote?: string;
  reviewedAt?: string;
  createdAt: string;
  advertisement: { _id: string; title: string; status: Advertisement["status"]; reportsCount?: number } | null;
  reportedBy: { _id: string; username: string; name: string } | null;
}

export interface ReviewReportInput {
  status: Exclude<ReportStatus, "pending">;
  resolutionNote?: string;
  /** Отклонить объявление, на которое пожаловались (если оно на модерации или активно). */
  removeAdvertisement?: boolean;
}

/** GET /admin/advertisements/pending — очередь модерации, старые первыми. */
export const listPendingAdvertisements = async (page = 1, limit = 20): Promise<Paged<PendingAdvertisement>> => {
  const r = await apiFetch<PendingAdvertisement[]>("/admin/advertisements/pending", { query: { page, limit } });
  return { items: r.data, meta: r.meta };
};

/** PATCH /admin/advertisements/:id/approve */
export const approveAdvertisement = async (id: string) =>
  (await apiFetch<Advertisement>(`/admin/advertisements/${id}/approve`, { method: "PATCH" })).data;

/** PATCH /admin/advertisements/:id/reject — reason 3–500 символов. */
export const rejectAdvertisement = async (id: string, reason: string) =>
  (await apiFetch<Advertisement>(`/admin/advertisements/${id}/reject`, { method: "PATCH", body: { reason } })).data;

/** GET /admin/reports — жалобы, новые первыми; фильтр по статусу. */
export const listReports = async (filters: { status?: ReportStatus; page?: number; limit?: number } = {}): Promise<Paged<Report>> => {
  const r = await apiFetch<Report[]>("/admin/reports", { query: { page: 1, limit: 20, ...filters } });
  return { items: r.data, meta: r.meta };
};

/** PATCH /admin/reports/:id — статус жалобы, комментарий (до 500), при необходимости отклонить объявление. */
export const reviewReport = async (id: string, input: ReviewReportInput) =>
  (await apiFetch<{ report: Report; advertisement: Advertisement | null }>(`/admin/reports/${id}`, { method: "PATCH", body: input })).data;

/** Количество элементов списка (meta.total) одним лёгким запросом — для сводки. */
export const countPendingAdvertisements = async () => (await apiFetch<unknown[]>("/admin/advertisements/pending", { query: { limit: 1 } })).meta?.total ?? 0;
export const countReports = async (status?: ReportStatus) => (await apiFetch<unknown[]>("/admin/reports", { query: { limit: 1, status } })).meta?.total ?? 0;
export const countPendingLocations = async () => (await apiFetch<unknown[]>("/admin/locations/pending", { query: { limit: 1 } })).meta?.total ?? 0;
export const countUsers = async () => (await apiFetch<unknown[]>("/admin/users", { query: { limit: 1 } })).meta?.total ?? 0;

// ───────────── Поверхности ─────────────

/** Поверхность, ожидающая подтверждения (permissionStatus: pending). */
export interface PendingLocation {
  _id: string;
  name: string;
  description?: string;
  address?: string;
  coordinates: { type: "Point"; coordinates: [number, number] };
  surfaceType: string;
  kind?: "surface" | "group";
  maxAdvertisements: number;
  status?: string;
  createdAt: string;
  createdBy: { _id: string; username: string; name: string } | null;
}

/** GET /admin/locations/pending — старые первыми. */
export const listPendingLocations = async (page = 1, limit = 20): Promise<Paged<PendingLocation>> => {
  const r = await apiFetch<PendingLocation[]>("/admin/locations/pending", { query: { page, limit } });
  return { items: r.data, meta: r.meta };
};

/** PATCH /admin/locations/:id/approve | /reject — без тела запроса. */
export const setLocationDecision = async (id: string, decision: "approve" | "reject") =>
  (await apiFetch<PendingLocation>(`/admin/locations/${id}/${decision}`, { method: "PATCH" })).data;

// ───────────── Пользователи ─────────────

export interface AdminUser {
  _id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  role: "user" | "admin";
  reputationScore: number;
  isBlocked: boolean;
  blockedReason?: string;
  createdAt: string;
}

/** GET /admin/users — поиск q (email, username, имя), фильтр isBlocked. */
export const listUsers = async (filters: { q?: string; isBlocked?: boolean; page?: number; limit?: number } = {}): Promise<Paged<AdminUser>> => {
  const r = await apiFetch<AdminUser[]>("/admin/users", { query: { page: 1, limit: 20, ...filters, isBlocked: filters.isBlocked === undefined ? undefined : String(filters.isBlocked) } });
  return { items: r.data, meta: r.meta };
};

/** PATCH /admin/users/:id/block — { isBlocked, reason?, removeAdvertisements? }. Блокировка отзывает токены пользователя. */
export const setUserBlocked = async (id: string, input: { isBlocked: boolean; reason?: string; removeAdvertisements?: boolean }) =>
  (await apiFetch<{ user: AdminUser; rejectedAdvertisements: number }>(`/admin/users/${id}/block`, { method: "PATCH", body: input })).data;
