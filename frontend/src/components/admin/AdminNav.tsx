"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n/shared";
import { cn } from "@/lib/cn";

const ITEMS: { href: string; label: MessageKey }[] = [
  { href: "/admin", label: "admin.overview" },
  { href: "/admin/moderation", label: "admin.moderation" },
  { href: "/admin/reports", label: "admin.reports" },
  { href: "/admin/locations", label: "admin.locations" },
  { href: "/admin/users", label: "admin.users" },
  { href: "/admin/notifications", label: "admin.broadcast" },
  { href: "/admin/finance", label: "admin.finance" },
  { href: "/admin/transactions", label: "admin.transactions" },
];

function AdminNavView({ pathname }: { pathname: string | null }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("admin.navLabel")} className="flex max-w-full gap-1 overflow-x-auto rounded-control bg-ink-100 p-1 [scrollbar-width:none]">
      {ITEMS.map((i) => {
        const active = pathname === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            // на узком экране вкладки прокручиваются — текущая должна быть видна
            ref={active ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}
            className={cn(
              "shrink-0 rounded-md px-4 py-2 text-sm font-bold transition-colors",
              active ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
            )}
          >
            {t(i.label)}
          </Link>
        );
      })}
    </nav>
  );
}

function AdminNavWithPath() {
  return <AdminNavView pathname={usePathname()} />;
}

export function AdminNav() {
  return (
    <Suspense fallback={<AdminNavView pathname={null} />}>
      <AdminNavWithPath />
    </Suspense>
  );
}
