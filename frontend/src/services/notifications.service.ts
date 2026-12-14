import { apiFetch } from "@/lib/api/client";
import type { PageMeta } from "@/types/api";
import type { AppNotification, NotificationBroadcast } from "@/types/domain";

/** GET /notifications — уведомления текущего пользователя (новые сверху). */
export const listNotifications = async (page = 1, limit = 20) => {
  const r = await apiFetch<AppNotification[]>("/notifications", { query: { page, limit } });
  return { items: r.data, meta: r.meta as (PageMeta & { unreadCount?: number }) | undefined };
};

export const getUnreadCount = async () => (await apiFetch<{ count: number }>("/notifications/unread-count")).data.count;

export const markNotificationRead = async (id: string) => (await apiFetch<AppNotification>(`/notifications/${id}/read`, { method: "PATCH" })).data;

export const markAllNotificationsRead = async () => (await apiFetch<{ updated: number }>("/notifications/read-all", { method: "PATCH" })).data;

// ───────────── Администратор ─────────────

export interface BroadcastInput {
  title: string;
  message: string;
  /** Один ключ на один текст: повтор запроса (двойной клик, сбой сети) не отправит рассылку второй раз. */
  idempotencyKey: string;
}

export const sendBroadcast = async (input: BroadcastInput) =>
  (await apiFetch<NotificationBroadcast>("/admin/notifications/broadcast", { method: "POST", body: input })).data;

export const listBroadcasts = async () => (await apiFetch<NotificationBroadcast[]>("/admin/notifications/broadcasts", { query: { limit: 20 } })).data;
