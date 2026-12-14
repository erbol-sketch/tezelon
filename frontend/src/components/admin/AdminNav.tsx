"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/admin", label: "Обзор" },
  { href: "/admin/moderation", label: "Модерация" },
  { href: "/admin/reports", label: "Жалобы" },
  { href: "/admin/locations", label: "Поверхности" },
  { href: "/admin/users", label: "Пользователи" },
  { href: "/admin/notifications", label: "Рассылка" },
];

function AdminNavView({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Разделы администратора" className="flex max-w-full gap-1 overflow-x-auto rounded-control bg-ink-100 p-1 [scrollbar-width:none]">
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
            {i.label}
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
