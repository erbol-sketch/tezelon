"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { placeName } from "@/i18n/shared";
import { daysLeft } from "@/lib/format";
import type { Advertisement } from "@/types/domain";
import { AdPoster } from "./AdPoster";
import { FavoriteButton } from "./FavoriteButton";

/**
 * Карточка объявления (данные GET /advertisements): вертикальная (сетка) или горизонтальная (список у карты).
 * Ссылка растянута на всю карточку (::after), кнопка «избранное» лежит поверх — вне ссылки.
 * Формат и категория на карточке не показываются — они на странице объявления.
 */
export function AdCard({ ad, layout = "grid", priority = false }: { ad: Advertisement; layout?: "grid" | "row"; priority?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const days = daysLeft(ad.expiresAt);
  const row = layout === "row";

  return (
    <article
      className={cn(
        "group relative flex w-full overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card transition hover:border-brand-200 hover:shadow-lift",
        row ? "flex-row" : "flex-col",
      )}
    >
      <div className={cn("relative shrink-0", row ? "w-28" : "aspect-[4/3]")}>
        <div className="absolute inset-0">
          <AdPoster ad={ad} className="h-full w-full" priority={priority} />
        </div>
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col", row ? "p-3 pr-11" : "p-3 sm:p-4")}>
        <h3 className={cn("line-clamp-2 break-words font-bold leading-snug text-ink-900", row ? "text-sm" : "text-sm sm:text-base")}>
          <Link href={`/ads/${ad._id}`} className="after:absolute after:inset-0 group-hover:text-brand-700 focus-visible:outline-none">
            {ad.title}
          </Link>
        </h3>
        {ad.location && (
          <p className="mt-2 flex items-start gap-1 text-xs text-ink-500">
            <Icon name="pin" size={14} className="mt-px shrink-0 text-brand-500" />
            <span className="line-clamp-1">{placeName(t, ad.location.name)}</span>
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
          <span className="line-clamp-1 font-bold text-ink-900">
            {ad.distanceMeters !== undefined ? i18n.distance(ad.distanceMeters) : ad.location?.address}
          </span>
          {days !== null && (
            <span className="flex shrink-0 items-center gap-1 text-ink-500">
              <Icon name="clock" size={14} /> {t("common.days", { n: days })}
            </span>
          )}
        </div>
      </div>
      <FavoriteButton adId={ad._id} className={cn("absolute z-10", row ? "right-2 top-2 h-8 w-8" : "right-2 top-2")} />
    </article>
  );
}
