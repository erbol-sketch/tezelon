"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AdPoster } from "@/components/ads/AdPoster";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { RequireAuth } from "@/components/profile/RequireAuth";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { categoryName, type MessageKey, placeName, rejectReason } from "@/i18n/shared";
import { cn } from "@/lib/cn";
import { listMyAdvertisements } from "@/services/advertisements.service";
import type { Advertisement, User } from "@/types/domain";

type Status = Advertisement["status"];

/** Фильтр GET /users/me/advertisements?status=; «Все» — полная история публикаций. */
const FILTERS: Array<{ status?: Status; label: MessageKey }> = [
  { label: "common.all" },
  { status: "active", label: "myAds.active" },
  { status: "pending", label: "adStatus.pending" },
  { status: "rejected", label: "myAds.rejected" },
  { status: "expired", label: "myAds.expired" },
];

export function MyAdsList() {
  const param = useSearchParams().get("status");
  const status = FILTERS.find((f) => f.status === param)?.status;
  return (
    <RequireAuth next={status ? `/profile/ads?status=${status}` : "/profile/ads"}>
      {(user) => <List user={user} status={status} />}
    </RequireAuth>
  );
}

function List({ user, status }: { user: User; status?: Status }) {
  const i18n = useI18n();
  const { t } = i18n;
  const mine = useApiQuery(`my-ads:${user._id}:${status ?? "all"}`, () => listMyAdvertisements(1, status));

  return (
    <>
      <nav aria-label={t("myAds.statusLabel")} className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {FILTERS.map((f) => {
          const active = f.status === status;
          return (
            <Link
              key={f.label}
              href={f.status ? `/profile/ads?status=${f.status}` : "/profile/ads"}
              replace
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                active ? "border-brand-600 bg-brand-600 text-white" : "border-ink-200 bg-surface text-ink-700 hover:border-ink-300",
              )}
            >
              {t(f.label)}
            </Link>
          );
        })}
      </nav>

      {mine.loading && <div className="h-40 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {mine.error != null && <ErrorState error={mine.error} onRetry={mine.reload} />}
      {mine.data && mine.data.items.length === 0 && (
        <EmptyState
          icon="paper"
          title={t("myAds.none")}
          text={status ? t("myAds.noneInStatus") : t("myAds.first")}
          action={
            <ButtonLink href="/publish">
              <Icon name="plus" size={16} /> {t("nav.create")}
            </ButtonLink>
          }
        />
      )}
      {mine.data && mine.data.items.length > 0 && (
        <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
          {mine.data.items.map((ad) => (
            <li key={ad._id}>
              <Link href={`/ads/${ad._id}`} className="flex items-center gap-3 p-3 hover:bg-ink-50 sm:gap-4">
                <AdPoster ad={ad} className="h-16 w-20 shrink-0 rounded-control" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{ad.title}</span>
                  <span className="block truncate text-xs text-ink-500">
                    {categoryName(t, ad.category)} · {ad.location ? placeName(t, ad.location.name) : "—"} · {i18n.date(ad.createdAt)}
                  </span>
                  {ad.status === "rejected" && ad.moderation?.reason && (
                    <span className="mt-0.5 block truncate text-xs text-danger-600">{t("myAds.reason", { reason: rejectReason(t, ad.moderation.reason) })}</span>
                  )}
                </span>
                <StatusBadge status={ad.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
