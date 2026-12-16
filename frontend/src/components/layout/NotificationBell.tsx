"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";

/** Колокольчик в шапке (только для вошедших): число непрочитанных и переход к уведомлениям. */
export function NotificationBell() {
  const { t } = useI18n();
  const { status } = useAuth();
  const count = useUnreadNotifications();
  if (status !== "authenticated") return null;
  return (
    <Link
      href="/notifications"
      aria-label={count ? t("notifications.withUnread", { n: count }) : t("notifications.title")}
      className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink-900 shadow-card transition-colors hover:bg-ink-50"
    >
      <Icon name="bell" size={24} />
      {count > 0 && (
        <span
          aria-hidden
          className={cn(
            "absolute -right-1 -top-1 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-danger-600 px-1 text-[0.6875rem] font-bold leading-none text-white ring-2 ring-canvas",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
