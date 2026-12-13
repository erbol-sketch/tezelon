"use client";

import { useEffect, useMemo, useState } from "react";
import { AdCard } from "@/components/ads/AdCard";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { categoryLabel } from "@/lib/categoryStyle";
import { cn } from "@/lib/cn";
import { AD_TYPE_LABEL, SURFACE_TYPE_LABEL, pluralize } from "@/lib/format";
import { makeProjector } from "@/lib/geo";
import { listAdvertisements } from "@/services/advertisements.service";
import { getCategories } from "@/services/categories.service";
import { getLocation } from "@/services/locations.service";
import { getMapLocations } from "@/services/map.service";
import type { AdType } from "@/types/domain";
import { CityMap } from "./CityMap";
import { MarkerLegend, SurfaceMarker } from "./SurfaceMarker";

type Props = {
  /** home — блок страницы; full — страница /map на всю высоту экрана */
  variant?: "home" | "full";
  initialQuery?: string;
  /** slug категории из ссылки (/map?category=jobs) */
  initialCategory?: string;
  initialSurfaceId?: string;
};

const TYPES = Object.keys(AD_TYPE_LABEL) as AdType[];

/**
 * Карта объявлений на реальных данных:
 *  - маркеры: GET /map/advertisements (фильтры категории и типа — на сервере);
 *  - список: GET /advertisements (q, categoryId, type, locationId выбранной поверхности).
 * Подложка — иллюстрация (CityMap), координаты проецируются на неё (lib/geo).
 */
export function MapExplorer({ variant = "home", initialQuery = "", initialCategory = "", initialSurfaceId }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [categorySlug, setCategorySlug] = useState(initialCategory);
  const [type, setType] = useState<AdType | "">("");
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSurfaceId);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const categories = useApiQuery("categories", getCategories);
  const categoryId = categorySlug ? categories.data?.find((c) => c.slug === categorySlug)?._id : "";
  const filtersReady = categoryId !== undefined; // slug из ссылки ждёт загрузки категорий

  const map = useApiQuery(filtersReady ? `map:${categoryId}:${type}` : null, () => getMapLocations({ categoryId, type }));
  const ads = useApiQuery(filtersReady ? `ads:${debouncedQuery}:${categoryId}:${type}:${selectedId ?? ""}` : null, () =>
    listAdvertisements({ q: debouncedQuery || undefined, categoryId, type, locationId: selectedId, sort: "newest", limit: 50 }),
  );

  const locations = useMemo(() => map.data ?? [], [map.data]);
  const project = useMemo(() => makeProjector(locations.map((l) => l.coordinates.coordinates)), [locations]);

  // Поиск подсвечивает поверхности, где совпало название, адрес или заголовок объявления
  const q = debouncedQuery.toLowerCase();
  const matches = (l: (typeof locations)[number]) =>
    !q || [l.name, l.address, ...l.previews.map((p) => p.title)].some((v) => v?.toLowerCase().includes(q));

  const selectedOnMap = locations.find((l) => l.locationId === selectedId);
  // Поверхность из ссылки может не иметь активных объявлений — тогда берём её из /locations/:id
  const selectedExtra = useApiQuery(selectedId && map.data && !selectedOnMap ? `loc:${selectedId}` : null, () => getLocation(selectedId!));
  const selected = selectedOnMap
    ? { id: selectedOnMap.locationId, name: selectedOnMap.name, address: selectedOnMap.address, surfaceType: selectedOnMap.surfaceType, active: selectedOnMap.activeAdvertisementsCount, max: selectedOnMap.maxAdvertisements }
    : selectedExtra.data
      ? { id: selectedExtra.data._id, name: selectedExtra.data.name, address: selectedExtra.data.address, surfaceType: selectedExtra.data.surfaceType, active: selectedExtra.data.activeAdvertisementsCount ?? 0, max: selectedExtra.data.maxAdvertisements }
      : undefined;

  const filtering = Boolean(debouncedQuery || categorySlug || type);
  const full = variant === "full";
  const list = ads.data?.items ?? [];

  const reset = () => {
    setQuery("");
    setDebouncedQuery("");
    setCategorySlug("");
    setType("");
    setSelectedId(undefined);
  };

  return (
    <div className={cn("overflow-hidden rounded-card border border-ink-200 bg-white shadow-card", full && "lg:rounded-none lg:border-x-0 lg:border-t-0")}>
      {/* Панель фильтров */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 p-3">
        <label className="flex h-10 min-w-0 flex-1 basis-56 items-center gap-2 rounded-control border border-ink-200 px-3 focus-within:border-brand-500">
          <Icon name="search" size={16} className="text-ink-400" />
          <span className="sr-only">Поиск по карте</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск на карте" maxLength={100} className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none" />
        </label>
        <select
          value={categorySlug}
          onChange={(e) => setCategorySlug(e.target.value)}
          aria-label="Категория"
          disabled={!categories.data}
          className="h-10 rounded-control border border-ink-200 bg-white px-3 text-sm font-semibold"
        >
          <option value="">Все категории</option>
          {categories.data?.map((c) => (
            <option key={c._id} value={c.slug}>{categoryLabel(c)}</option>
          ))}
        </select>
        <div className="flex rounded-control bg-ink-100 p-1" role="group" aria-label="Тип объявления">
          {(["", ...TYPES] as const).map((t) => (
            <button
              key={t || "all"}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn("h-8 rounded-md px-3 text-xs font-bold transition-colors", type === t ? "bg-white text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
            >
              {t ? AD_TYPE_LABEL[t] : "Все"}
            </button>
          ))}
        </div>
        {(filtering || selectedId) && (
          <button type="button" onClick={reset} className="h-10 px-2 text-sm font-semibold text-brand-700 hover:underline">
            Сбросить
          </button>
        )}
      </div>

      <div className={cn("grid lg:grid-cols-[1fr_380px]", full ? "lg:h-[calc(100vh-11rem)]" : "lg:h-[560px]")}>
        {/* Карта */}
        <div className={cn("relative min-h-[360px] overflow-hidden", full ? "h-[60vh] lg:h-auto" : "h-[420px] lg:h-auto")}>
          <CityMap />
          {locations.map((l) => {
            const { x, y } = project(l.coordinates.coordinates);
            return (
              <SurfaceMarker
                key={l.locationId}
                name={l.name}
                count={l.activeAdvertisementsCount}
                color={l.markerColor}
                x={x}
                y={y}
                selected={l.locationId === selectedId}
                dimmed={Boolean(q) && !matches(l)}
                onSelect={() => setSelectedId(l.locationId === selectedId ? undefined : l.locationId)}
              />
            );
          })}
          {map.loading && (
            <div className="absolute inset-0 grid place-items-center bg-white/40" aria-busy="true">
              <span className="rounded-control bg-white px-3 py-2 text-sm font-semibold shadow-card">Загрузка карты…</span>
            </div>
          )}
          {map.error != null && (
            <div className="absolute inset-x-3 top-3">
              <ErrorState error={map.error} onRetry={map.reload} className="py-6" />
            </div>
          )}
          {map.data && locations.length === 0 && (
            <div className="absolute inset-x-3 top-3 rounded-control bg-white/95 px-4 py-3 text-sm font-semibold shadow-card">
              {filtering ? "По этим фильтрам поверхностей с объявлениями нет." : "Пока нет поверхностей с активными объявлениями."}
            </div>
          )}
          <MarkerLegend className="absolute bottom-3 left-3 right-3 sm:right-auto" />
        </div>

        {/* Панель объявлений */}
        <aside className="flex min-h-0 flex-col border-t border-ink-200 lg:border-l lg:border-t-0">
          {selected ? (
            <div className="border-b border-ink-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wide text-brand-700">{SURFACE_TYPE_LABEL[selected.surfaceType]}</span>
                  <h3 className="mt-0.5 font-extrabold leading-snug">{selected.name}</h3>
                  {selected.address && <p className="mt-1 text-sm text-ink-500">{selected.address}</p>}
                </div>
                <button type="button" onClick={() => setSelectedId(undefined)} aria-label="Закрыть поверхность" className="rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-900">
                  <Icon name="x" size={18} />
                </button>
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-xs font-semibold text-ink-500">
                  <span>Занято {selected.active} из {selected.max}</span>
                  <span className="text-ink-900">Свободно {Math.max(0, selected.max - selected.active)}</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink-100">
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, (selected.active / Math.max(1, selected.max)) * 100)}%` }} />
                </div>
              </div>
              <ButtonLink href={`/publish?surface=${selected.id}`} size="sm" className="mt-3 w-full">
                <Icon name="plus" size={16} /> Разместить здесь
              </ButtonLink>
            </div>
          ) : (
            <div className="border-b border-ink-200 px-4 py-3">
              <h3 className="font-extrabold">Объявления</h3>
              <p className="text-xs text-ink-500">Выберите маркер, чтобы увидеть объявления поверхности</p>
            </div>
          )}
          <div className="px-4 pt-3 text-xs font-semibold text-ink-500" aria-live="polite">
            {ads.loading ? "Загрузка…" : ads.data ? pluralize(ads.data.meta?.total ?? list.length, ["объявление", "объявления", "объявлений"]) : ""}
          </div>
          <ul className={cn("flex-1 space-y-3 overflow-y-auto p-4 pt-2", !full && "max-h-[520px] lg:max-h-none")}>
            {ads.error != null && (
              <li>
                <ErrorState error={ads.error} onRetry={ads.reload} className="py-6" />
              </li>
            )}
            {list.map((ad) => (
              <li key={ad._id}>
                <AdCard ad={ad} layout="row" />
              </li>
            ))}
            {ads.data && list.length === 0 && (
              <li className="rounded-card border border-dashed border-ink-300 p-6 text-center text-sm text-ink-500">
                {selected ? "На этой поверхности пока нет подходящих объявлений." : "Ничего не найдено. Измените запрос или фильтры."}
              </li>
            )}
          </ul>
        </aside>
      </div>
    </div>
  );
}
