/**
 * Панель администратора: существующие маршруты backend /api/v1/admin/* (protect + adminOnly),
 * те же, что использует сайт (frontend/src/services/admin.service.ts). Права окончательно проверяет backend.
 */
import type { AdStatus, AdType, Advertisement, SurfaceType, User } from "@/types/domain";
import type { AnyReportReason, ReportStatus } from "@/i18n/shared/report";
import { apiFetch } from "./client";
import type { Paged } from "./services";

const PAGE_SIZE = 20;

type Person = { _id: string; username: string; name: string };

const list = async <T>(path: string, page: number, query: Record<string, string | undefined> = {}, signal?: AbortSignal): Promise<Paged<T>> => {
  const r = await apiFetch<T[]>(path, { query: { page, limit: PAGE_SIZE, ...query }, signal });
  return { items: r.data, meta: r.meta };
};

/** Количество элементов списка (meta.total) одним лёгким запросом — отдельного API статистики нет. */
const count = async (path: string, query: Record<string, string> = {}, signal?: AbortSignal) =>
  (await apiFetch<unknown[]>(path, { query: { limit: 1, ...query }, signal })).meta?.total ?? 0;

export const countUsers = (signal?: AbortSignal) => count("/admin/users", {}, signal);

export const getOverview = async (signal?: AbortSignal) => {
  const [ads, reports, locations, users] = await Promise.all([
    count("/admin/advertisements/pending", {}, signal),
    count("/admin/reports", { status: "pending" }, signal),
    count("/admin/locations/pending", {}, signal),
    countUsers(signal),
  ]);
  return { ads, reports, locations, users };
};

// ───────────── Модерация объявлений ─────────────

export interface PendingAdvertisement {
  _id: string;
  title: string;
  description?: string;
  type: AdType;
  imageUrl?: string;
  durationDays: number;
  createdAt: string;
  category: Advertisement["category"];
  user: (Person & { email?: string; reputationScore?: number; isBlocked?: boolean }) | null;
  location: { _id: string; name: string; address?: string } | null;
  captureImage?: { url: string };
  captureMetadata?: { capturedAt: string; accuracy: number; distanceMeters?: number };
  autoModeration?: { verdict: "SAFE" | "REVIEW" | "REJECT"; reasons?: string[]; matchedTerms?: string[] };
}

/** Старые первыми. */
export const listPendingAdvertisements = (page: number, signal?: AbortSignal) =>
  list<PendingAdvertisement>("/admin/advertisements/pending", page, {}, signal);

export const approveAdvertisement = async (id: string) => {
  await apiFetch<Advertisement>(`/admin/advertisements/${id}/approve`, { method: "PATCH" });
};

/** reason — 3–500 символов, его увидит автор. */
export const rejectAdvertisement = async (id: string, reason: string) => {
  await apiFetch<Advertisement>(`/admin/advertisements/${id}/reject`, { method: "PATCH", body: { reason } });
};

// ───────────── Жалобы ─────────────

export type { ReportStatus };
export type ReportReason = AnyReportReason;

export interface Report {
  _id: string;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  resolutionNote?: string;
  reviewedAt?: string;
  reviewedBy?: Person | null;
  advertisementRemoved?: boolean;
  createdAt: string;
  advertisement: {
    _id: string;
    title: string;
    status: AdStatus;
    type?: AdType;
    imageUrl?: string;
    captureImage?: { url: string };
    reportsCount?: number;
    user?: Person | null;
  } | null;
  /** Автор объявления на момент жалобы */
  advertisementOwner?: Person | null;
  reportedBy: Person | null;
}

/** GET /admin/reports/:id — с содержанием объявления, историей и счётчиками жалоб на него. */
export interface ReportDetails extends Omit<Report, "advertisement"> {
  advertisement: (NonNullable<Report["advertisement"]> & {
    description?: string;
    location?: { _id: string; name: string; address?: string; surfaceType?: string } | null;
    category?: { _id: string; name: string; slug: string } | null;
    moderation?: { reason?: string };
  }) | null;
  history: { status: ReportStatus; by: Person | null; at: string; note?: string; advertisementRemoved?: boolean }[];
  advertisementReports: Record<ReportStatus, number>;
}

export interface ReviewReportInput {
  status: Exclude<ReportStatus, "pending">;
  resolutionNote?: string;
  /** Только со status=resolved: удалить (снять) объявление, если оно активно или на модерации */
  removeAdvertisement?: boolean;
}

export const listReports = (page: number, status?: ReportStatus, signal?: AbortSignal) => list<Report>("/admin/reports", page, { status }, signal);

export const getReport = async (id: string, signal?: AbortSignal) => (await apiFetch<ReportDetails>(`/admin/reports/${id}`, { signal })).data;

/** advertisement в ответе — снятое объявление или null, если снимать было нечего. */
export const reviewReport = async (id: string, input: ReviewReportInput) =>
  (await apiFetch<{ report: Report; advertisement: Advertisement | null; advertisementAlreadyInactive?: boolean }>(`/admin/reports/${id}`, { method: "PATCH", body: input })).data;

// ───────────── Поверхности ─────────────

export interface PendingLocation {
  _id: string;
  name: string;
  description?: string;
  address?: string;
  coordinates: { type: "Point"; coordinates: [number, number] };
  surfaceType: SurfaceType;
  kind?: "surface" | "group";
  maxAdvertisements: number;
  createdAt: string;
  createdBy: Person | null;
}

export const listPendingLocations = (page: number, signal?: AbortSignal) => list<PendingLocation>("/admin/locations/pending", page, {}, signal);

export const setLocationDecision = async (id: string, decision: "approve" | "reject") => {
  await apiFetch<unknown>(`/admin/locations/${id}/${decision}`, { method: "PATCH" });
};

// ───────────── Пользователи ─────────────

export interface AdminUser extends User {
  isBlocked: boolean;
  blockedReason?: string;
}

/** q — поиск по email, логину и имени. */
export const listUsers = (page: number, filters: { q?: string; isBlocked?: boolean }, signal?: AbortSignal) =>
  list<AdminUser>("/admin/users", page, { q: filters.q, isBlocked: filters.isBlocked === undefined ? undefined : String(filters.isBlocked) }, signal);

/** Блокировка завершает все сеансы пользователя. */
export const setUserBlocked = async (id: string, input: { isBlocked: boolean; reason?: string; removeAdvertisements?: boolean }) =>
  (await apiFetch<{ rejectedAdvertisements: number }>(`/admin/users/${id}/block`, { method: "PATCH", body: input })).data;

// ───────────── Рассылка ─────────────

export interface Broadcast {
  _id: string;
  title: string;
  message: string;
  status: "sending" | "completed" | "failed";
  recipientsCount: number;
  createdAt: string;
  createdBy?: Person | string | null;
}

/**
 * Реальная отправка всем незаблокированным пользователям, отменить нельзя.
 * Один idempotencyKey на один текст: повтор запроса после сбоя сети не отправит рассылку второй раз.
 */
export const sendBroadcast = async (input: { title: string; message: string; idempotencyKey: string }) =>
  (await apiFetch<Broadcast>("/admin/notifications/broadcast", { method: "POST", body: input, timeoutMs: 120_000 })).data;

export const listBroadcasts = (page: number, signal?: AbortSignal) => list<Broadcast>("/admin/notifications/broadcasts", page, {}, signal);
