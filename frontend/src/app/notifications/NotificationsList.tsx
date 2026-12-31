"use client";

import { useCallback, useEffect, useState } from "react";
import { RequireAuth } from "@/components/profile/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { refreshUnreadCount, useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/services/notifications.service";
import type { AppNotification } from "@/types/domain";

const PAGE_SIZE = 20;

export function NotificationsList() {
  return <RequireAuth next="/notifications">{(user) => <List key={user._id} />}</RequireAuth>;
}

/** Список уведомлений: новые сверху, непрочитанные выделены. Открытие уведомления отмечает его прочитанным. */
function List() {
  const { t } = useI18n();
  const unread = useUnreadNotifications();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const apply = useCallback((p: number, r: Awaited<ReturnType<typeof listNotifications>>) => {
    setItems((prev) => (p === 1 || !prev ? r.items : [...prev, ...r.items.filter((n) => !prev.some((x) => x._id === n._id))]));
    setTotalPages(r.meta?.totalPages ?? 1);
    setPage(p);
  }, []);
  const load = useCallback(async (p: number) => apply(p, await listNotifications(p, PAGE_SIZE)), [apply]);

  // Первая страница (и повтор после ошибки)
  useEffect(() => {
    let active = true;
    listNotifications(1, PAGE_SIZE).then(
      (r) => active && apply(1, r),
      (err: unknown) => active && setError(err),
    );
    return () => {
      active = false;
    };
  }, [apply, attempt]);

  const setRead = (id: string, readAt: string | null) => setItems((prev) => prev?.map((n) => (n._id === id ? { ...n, readAt } : n)) ?? null);

  const open = async (n: AppNotification) => {
    setOpenId((cur) => (cur === n._id ? null : n._id));
    if (n.readAt) return;
    setRead(n._id, new Date().toISOString());
    try {
      const saved = await markNotificationRead(n._id);
      setRead(n._id, saved.readAt);
    } catch {
      setRead(n._id, null);
    }
    void refreshUnreadCount();
  };

  const readAll = async () => {
    const now = new Date().toISOString();
    setItems((prev) => prev?.map((n) => (n.readAt ? n : { ...n, readAt: now })) ?? null);
    await markAllNotificationsRead().catch(() => load(1));
    void refreshUnreadCount();
  };

  if (error != null && !items) return <ErrorState error={error} onRetry={() => { setError(null); setAttempt((a) => a + 1); }} />;
  if (!items) return <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  if (items.length === 0) return <EmptyState icon="bell" title={t("notifications.empty")} text={t("notifications.emptyText")} />;

  const hasUnread = unread > 0 || items.some((n) => !n.readAt);

  return (
    <>
      <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink-500">{unread > 0 ? t("profile.unread", { n: unread }) : t("notifications.allRead")}</p>
        {hasUnread && (
          <Button variant="ghost" size="sm" onClick={() => void readAll()}>
            <Icon name="check" size={16} /> {t("notifications.readAll")}
          </Button>
        )}
      </div>
      <ul className="space-y-2">
        {items.map((n) => (
          <NotificationItem key={n._id} n={n} open={openId === n._id} onOpen={() => void open(n)} />
        ))}
      </ul>
      {page < totalPages && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            disabled={loadingMore}
            onClick={() => {
              setLoadingMore(true);
              load(page + 1).catch(setError).finally(() => setLoadingMore(false));
            }}
          >
            {loadingMore ? t("common.loading") : t("notifications.more")}
          </Button>
        </div>
      )}
    </>
  );
}

function NotificationItem({ n, open, onOpen }: { n: AppNotification; open: boolean; onOpen: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const unread = !n.readAt;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        className={cn(
          "flex w-full gap-3 rounded-card border p-4 text-left shadow-card transition-colors",
          unread ? "border-brand-200 bg-surface" : "border-ink-200 bg-surface/70 hover:bg-surface",
        )}
      >
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", unread ? "bg-brand-600 text-white" : "bg-ink-100 text-ink-500")}>
          <Icon name="bell" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn("break-words", unread ? "font-extrabold text-ink-900" : "font-semibold text-ink-700")}>{n.title}</span>
            <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs font-medium text-ink-500">
              {i18n.date(n.createdAt)}
              {unread && <span className="h-2 w-2 rounded-full bg-brand-600" aria-label={t("notifications.unread")} />}
            </span>
          </span>
          <span className={cn("mt-1 block whitespace-pre-line break-words text-sm", unread ? "text-ink-700" : "text-ink-500", !open && "line-clamp-2")}>{n.message}</span>
        </span>
      </button>
    </li>
  );
}

