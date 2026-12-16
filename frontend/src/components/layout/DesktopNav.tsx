"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { NAV_ITEMS, isActive } from "./navItems";

/** Верхняя навигация (≥ lg). «Разместить» и «Профиль» вынесены в кнопки справа. */
export function DesktopNavView({ pathname }: { pathname: string | null }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("nav.sectionsLabel")} className="hidden items-center gap-1 lg:flex">
      {NAV_ITEMS.filter((i) => !i.primary && i.href !== "/profile").map((item) => {
        const active = pathname !== null && isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-control px-3 py-2 text-sm font-semibold transition-colors",
              active ? "bg-surface text-brand-700 shadow-card" : "text-ink-700 hover:bg-ink-100 hover:text-ink-900",
            )}
          >
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );
}

function DesktopNavWithPath() {
  return <DesktopNavView pathname={usePathname()} />;
}

/** Путь страницы — динамические данные: до их получения меню рендерится без подсветки (Next 16, Cache Components). */
export function DesktopNav() {
  return (
    <Suspense fallback={<DesktopNavView pathname={null} />}>
      <DesktopNavWithPath />
    </Suspense>
  );
}
