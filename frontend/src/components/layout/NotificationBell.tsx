"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { cn } from "@/lib/cn";
import { pluralize } from "@/lib/format";

/** Колокольчик в шапке (только для вошедших): число непрочитанных и переход к уведомлениям. */
export function NotificationBell() {
  const { status } = useAuth();
  const count = useUnreadNotifications();
  if (status !== "authenticated") return null;
  return (
    <Link
      href="/notifications"
      aria-label={count ? `Уведомления: ${pluralize(count, ["непрочитанное", "непрочитанных", "непрочитанных"])}` : "Уведомления"}
      className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-900 md:h-10 md:w-10"
    >
      <Icon name="bell" size={22} />
      {count > 0 && (
        <span
          aria-hidden
          className={cn(
            "absolute -right-0.5 -top-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-danger-600 px-1 text-[0.6875rem] font-bold leading-none text-white ring-2 ring-canvas",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
