import { apiFetch } from "@/lib/api/client";
import type { PageMeta } from "@/types/api";
import type { AdType, Advertisement } from "@/types/domain";
import type { ReportReason } from "@/i18n/shared/report";

export interface AdFilters {
  q?: string;
  categoryId?: string;
  type?: AdType | "";
  locationId?: string;
  sort?: "newest" | "oldest" | "expiring";
  page?: number;
  limit?: number;
}

export interface Paged<T> {
  items: T[];
  meta?: PageMeta;
}

/** GET /advertisements — публичный список активных объявлений. */
export const listAdvertisements = async (filters: AdFilters = {}, init?: RequestInit): Promise<Paged<Advertisement>> => {
  const r = await apiFetch<Advertisement[]>("/advertisements", { ...init, query: { ...filters } });
  return { items: r.data, meta: r.meta };
};

/** GET /advertisements/:id — публично активное; владельцу и админу — в любом статусе. */
export const getAdvertisement = async (id: string, init?: RequestInit) => (await apiFetch<Advertisement>(`/advertisements/${id}`, init)).data;

/** POST /reports — жалоба на опубликованное чужое объявление (одна от пользователя). */
export const createReport = async (input: { advertisementId: string; reason: ReportReason; description?: string }) =>
  (await apiFetch<{ _id: string; status: string }>("/reports", { method: "POST", body: input })).data;

/** GET /users/me/advertisements — объявления текущего пользователя (все статусы или один). */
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

/** POST /advertisements — финальный шаг сессии публикации. */
export const createAdvertisement = async (input: CreateAdvertisementInput) =>
  (await apiFetch<Advertisement>("/advertisements", { method: "POST", body: input })).data;
