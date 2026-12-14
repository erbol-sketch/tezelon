import Link from "next/link";
import { CityMap } from "@/components/map/CityMap";
import { Badge } from "@/components/ui/Badge";
import { BackButton } from "@/components/ui/BackButton";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { categoryLabel } from "@/lib/categoryStyle";
import { AD_TYPE_LABEL, SURFACE_TYPE_LABEL, daysLeft, formatDate, pluralize } from "@/lib/format";
import type { Advertisement } from "@/types/domain";
import { AdPoster } from "./AdPoster";
import { FavoriteButton } from "./FavoriteButton";
import { StatusBadge } from "./StatusBadge";

/** Страница объявления (данные GET /advertisements/:id). Используется и сервером, и клиентом (владелец). */
export function AdDetailView({ ad }: { ad: Advertisement }) {
  const author = typeof ad.user === "object" ? ad.user : undefined;
  const days = daysLeft(ad.expiresAt);
  const facts: Array<[string, string]> = [
    ["Категория", categoryLabel(ad.category) || "—"],
    ["Формат", AD_TYPE_LABEL[ad.type]],
    ["Опубликовано", ad.activatedAt ? formatDate(ad.activatedAt) : "ещё не опубликовано"],
    ["Действует ещё", days !== null ? pluralize(days, ["день", "дня", "дней"]) : "—"],
    ["Автор", author ? author.name || author.username : "—"],
  ];

  return (
    <>
      <nav aria-label="Навигация" className="mb-4 hidden flex-wrap items-center gap-1 text-sm text-ink-500 lg:flex">
        <BackButton className="mr-3" />
        <Link href="/" className="hover:text-ink-900">Главная</Link>
        <Icon name="chevronRight" size={14} />
        {ad.category && (
          <>
            <Link href={`/map?category=${ad.category.slug}`} className="hover:text-ink-900">{categoryLabel(ad.category)}</Link>
            <Icon name="chevronRight" size={14} />
          </>
        )}
        <span className="line-clamp-1 text-ink-900">{ad.title}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Телефон и планшет: от края до края, сразу под верхней панелью (-mt компенсирует отступ страницы) */}
        <article className="relative -mx-4 -mt-4 min-w-0 overflow-hidden border-b border-ink-200 bg-surface sm:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-card lg:border lg:shadow-card">
          <AdPoster ad={ad} large priority className="h-[60svh] max-h-[40rem] min-h-72 w-full" />
          <FavoriteButton adId={ad._id} className="absolute right-3 top-3" />
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap gap-2">
              {ad.status !== "active" && <StatusBadge status={ad.status} />}
              {ad.category && <Badge tone="brand">{categoryLabel(ad.category)}</Badge>}
              <Badge>{AD_TYPE_LABEL[ad.type]}</Badge>
              <Badge tone="success">
                <Icon name="camera" size={14} /> Снято на месте
              </Badge>
            </div>
            {ad.status === "rejected" && ad.moderation?.reason && (
              <p className="mt-3 rounded-control bg-ink-100 px-3 py-2 text-sm text-ink-700">Причина отклонения: {ad.moderation.reason}</p>
            )}
            <h1 className="mt-3 break-words text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{ad.title}</h1>
            {ad.description && <p className="mt-4 whitespace-pre-line break-words leading-relaxed text-ink-700">{ad.description}</p>}
            <dl className="mt-6 grid gap-x-6 gap-y-3 border-t border-ink-200 pt-5 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 sm:block">
                  <dt className="text-ink-500">{k}</dt>
                  <dd className="font-semibold text-ink-900">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </article>

        <aside className="space-y-4">
          {ad.location && (
            <div className="overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
              <div className="relative h-44">
                <CityMap />
                <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full text-brand-700">
                  <Icon name="pin" size={36} strokeWidth={2.5} className="fill-signal-400" />
                </span>
              </div>
              <div className="p-4">
                <span className="text-xs font-bold uppercase tracking-wide text-brand-700">{SURFACE_TYPE_LABEL[ad.location.surfaceType]}</span>
                <h2 className="mt-0.5 font-extrabold">{ad.location.name}</h2>
                {ad.location.address && <p className="mt-1 text-sm text-ink-500">{ad.location.address}</p>}
                <ButtonLink href={`/map?surface=${ad.location._id}`} className="mt-4 w-full">
                  <Icon name="map" size={18} /> Показать на карте
                </ButtonLink>
              </div>
            </div>
          )}
          <div className="rounded-card border border-ink-200 bg-surface p-4 text-sm text-ink-500 shadow-card">
            <p className="flex gap-2">
              <Icon name="camera" size={18} className="shrink-0 text-ink-400" />
              Снимок поверхности сделан камерой приложения. Координаты сообщает устройство автора; они сверяются с адресом поверхности.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
