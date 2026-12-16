"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { NAV_ITEMS, isActive } from "./navItems";

/**
 * Нижняя навигация для телефонов и планшетов (< lg): пять разделов,
 * центральная кнопка «Разместить» крупнее и приподнята. Учитывает safe area iPhone.
 */
export function BottomNavView({ pathname }: { pathname: string | null }) {
  const { t } = useI18n();
  return (
    <nav
      aria-label={t("nav.mainLabel")}
      className="fixed inset-x-0 bottom-0 z-50 bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 md:h-[4.5rem] md:max-w-2xl">
        {NAV_ITEMS.map((item) => {
          const active = pathname !== null && isActive(item.href, pathname);
          if (item.primary) {
            return (
              <li key={item.href} className="flex justify-center">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className="-mt-5 flex flex-col items-center gap-1 text-[11px] font-bold text-ink-900 md:text-xs"
                >
                  <span
                    className={cn(
                      "grid h-14 w-14 place-items-center rounded-full bg-brand-600 text-white shadow-lift ring-4 ring-canvas transition-colors active:bg-brand-800 md:h-[3.75rem] md:w-[3.75rem]",
                      active && "bg-brand-800",
                    )}
                  >
                    <Icon name="plus" size={28} strokeWidth={2.5} />
                  </span>
                  {t(item.label)}
                </Link>
              </li>
            );
          }
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors md:text-xs",
                  active ? "text-brand-700" : "text-ink-500 hover:text-ink-900",
                )}
              >
                {active && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand-600" />}
                <Icon name={item.icon} size={22} strokeWidth={active ? 2.4 : 2} className={active && item.icon === "heart" ? "fill-current" : undefined} />
                {t(item.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function BottomNavWithPath() {
  return <BottomNavView pathname={usePathname()} />;
}

/** Путь страницы — динамические данные: до их получения меню рендерится без подсветки (Next 16, Cache Components). */
export function BottomNav() {
  return (
    <Suspense fallback={<BottomNavView pathname={null} />}>
      <BottomNavWithPath />
    </Suspense>
  );
}
