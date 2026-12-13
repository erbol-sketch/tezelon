"use client";

import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AdCard } from "@/components/ads/AdCard";
import { CategorySelect } from "@/components/search/CategorySelect";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { cn } from "@/lib/cn";
import { AD_TYPE_LABEL, SURFACE_TYPE_LABEL, pluralize } from "@/lib/format";
import { listAdvertisements } from "@/services/advertisements.service";
import { getCategories } from "@/services/categories.service";
import { getLocation } from "@/services/locations.service";
import { getMapLocations } from "@/services/map.service";
import type { AdType, MapLocation } from "@/types/domain";
import { MarkerLegend } from "./SurfaceMarker";

// Leaflet обращается к window — только на клиенте. Чанк карты при плохой мобильной сети может не загрузиться
// с первого раза — одна повторная попытка через секунду, прежде чем показать ошибку.
const loadLeafletMap = () =>
  import("./LeafletMap").catch(() => new Promise<void>((r) => setTimeout(r, 1000)).then(() => import("./LeafletMap")));
const LeafletMap = dynamic(loadLeafletMap, {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-ink-100" aria-busy="true" aria-label="Загрузка карты" />,
});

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
 * Подложка — Leaflet + OpenStreetMap; маркеры загружаются только для видимой области (bbox).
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

  // Область карты (bbox с запасом) приходит из LeafletMap; запрос — только когда вид вышел за загруженную область
  const [bbox, setBbox] = useState<string | null>(null);
  const map = useApiQuery(filtersReady && bbox ? `map:${categoryId}:${type}:${bbox}` : null, () => getMapLocations({ categoryId, type, bbox: bbox! }));
  const ads = useApiQuery(filtersReady ? `ads:${debouncedQuery}:${categoryId}:${type}:${selectedId ?? ""}` : null, () =>
    listAdvertisements({ q: debouncedQuery || undefined, categoryId, type, locationId: selectedId, sort: "newest", limit: 50 }),
  );

  // Пока грузится новая область, на карте остаются прежние маркеры (без мигания)
  const [shown, setShown] = useState<{ source?: MapLocation[]; list: MapLocation[] }>({ list: [] });
  if (map.data && map.data !== shown.source) setShown({ source: map.data, list: map.data });
  const locations = shown.list;

  // Поиск подсвечивает поверхности, где совпало название, адрес или заголовок объявления
  const q = debouncedQuery.toLowerCase();

  const dimmedIds = useMemo(
    () => new Set(q ? locations.filter((l) => ![l.name, l.address, ...l.previews.map((p) => p.title)].some((v) => v?.toLowerCase().includes(q))).map((l) => l.locationId) : []),
    [locations, q],
  );

  // Поверхность/группа из ссылки (/map?surface=): карта открывается на ней, без запроса геолокации
  const preset = useApiQuery(initialSurfaceId ? `loc:${initialSurfaceId}` : null, () => getLocation(initialSurfaceId!));
  const presetSettled = !initialSurfaceId || preset.data !== undefined || preset.error !== undefined;
  // Карта Leaflet и переходы Next 16 (Cache Components): уходя со страницы, Next не размонтирует её, а прячет в <Activity>.
  // При этом react-leaflet удаляет экземпляр карты (эффекты очищаются), а при возврате React восстанавливает старый,
  // уже удалённый экземпляр → «Map container is being reused by another instance» и падение страницы.
  // Поэтому при скрытии карта получает новый key и при возврате создаётся заново — на том же месте, где её оставили.
  const [mapGen, setMapGen] = useState(0);
  const lastView = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const [savedView, setSavedView] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  useLayoutEffect(
    () => () => {
      setSavedView(lastView.current);
      setMapGen((g) => g + 1);
    },
    [],
  );
  const rememberView = useCallback((v: { lat: number; lng: number; zoom?: number }) => {
    lastView.current = { lat: v.lat, lng: v.lng, zoom: v.zoom ?? 12 };
  }, []);

  const presetFocus = useMemo(() => {
    const c = preset.data?.coordinates?.coordinates;
    return c ? { lng: c[0], lat: c[1], zoom: 17 } : undefined;
  }, [preset.data]);
  // Пересозданная карта открывается на сохранённом виде (без повторного запроса геолокации)
  const focus = savedView ?? presetFocus;

  const selectedOnMap = locations.find((l) => l.locationId === selectedId);
  // Поверхность из ссылки может не иметь активных объявлений — тогда берём её из /locations/:id
  const selectedExtra = useApiQuery(selectedId && !selectedOnMap ? `loc:${selectedId}` : null, () => getLocation(selectedId!));
  const selected = selectedOnMap
    ? { id: selectedOnMap.locationId, name: selectedOnMap.name, address: selectedOnMap.address, surfaceType: selectedOnMap.surfaceType, active: selectedOnMap.activeAdvertisementsCount, max: selectedOnMap.maxAdvertisements }
    : selectedExtra.data
      ? { id: selectedExtra.data._id, name: selectedExtra.data.name, address: selectedExtra.data.address, surfaceType: selectedExtra.data.surfaceType, active: selectedExtra.data.activeAdvertisementsCount ?? 0, max: selectedExtra.data.maxAdvertisements }
      : undefined;

  const filtering = Boolean(debouncedQuery || categorySlug || type);
  const full = variant === "full";

  // Полноэкранный режим карты: Fullscreen API, если есть; иначе (iPhone) — карта фиксируется поверх страницы
  const [fullscreen, setFullscreen] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const enterFullscreen = () => {
    setFullscreen(true);
    const el = mapBoxRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    if (!el) return;
    try {
      if (el.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
      else el.webkitRequestFullscreen?.();
    } catch {
      // браузер отказал — остаётся фиксированный режим поверх страницы
    }
  };
  const exitFullscreen = useCallback(() => {
    setFullscreen(false);
    const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (doc.webkitFullscreenElement) doc.webkitExitFullscreen?.();
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    // Выход системным жестом или Esc в нативном режиме
    const onChange = () => {
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) setFullscreen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exitFullscreen();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden"; // страница под картой не прокручивается
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = overflow;
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen, exitFullscreen]);

  // «Все объявления» в попапе: в полноэкранном режиме выходим из него и показываем список
  const showAds = (id: string) => {
    setSelectedId(id);
    if (!fullscreen) return;
    exitFullscreen();
    requestAnimationFrame(() => asideRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  // Карта занимает всю высоту от своего верхнего края до низа экрана (телефон — до нижней навигации)
  const mapBoxRef = useRef<HTMLDivElement>(null);
  const [mapTop, setMapTop] = useState<number | null>(null);
  useEffect(() => {
    const el = mapBoxRef.current;
    if (!full || !el || fullscreen) return;
    const measure = () => setMapTop(Math.round(el.getBoundingClientRect().top + window.scrollY));
    const raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    // высота шапки меняется после загрузки (вход, поиск) — пересчитываем
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [full, fullscreen]);
  const list = ads.data?.items ?? [];

  const reset = () => {
    setQuery("");
    setDebouncedQuery("");
    setCategorySlug("");
    setType("");
    setSelectedId(undefined);
  };

  return (
    <div
      style={mapTop !== null ? ({ "--map-top": `${mapTop}px` } as CSSProperties) : undefined}
      className={cn("overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card", full && "lg:rounded-none lg:border-x-0 lg:border-t-0")}
    >
      {/* Панель фильтров */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 p-3">
        {/* Поиск и категория — одно поле: запрос слева, категория справа */}
        <div className="flex h-10 min-w-0 flex-1 basis-72 items-center overflow-hidden rounded-control border border-ink-200 bg-surface focus-within:border-brand-500 focus-within:ring-1 focus-within:ring-brand-500">
          <label className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3">
            <Icon name="search" size={16} className="shrink-0 text-ink-400" />
            <span className="sr-only">Поиск по карте</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск на карте" maxLength={100} className="h-full min-w-0 flex-1 bg-transparent pr-2 text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none" />
          </label>
          <CategorySelect value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)} disabled={!categories.data} categories={categories.data} />
        </div>
        <div className="flex rounded-control bg-ink-100 p-1" role="group" aria-label="Тип объявления">
          {(["", ...TYPES] as const).map((t) => (
            <button
              key={t || "all"}
              type="button"
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className={cn("h-8 rounded-md px-3 text-xs font-bold transition-colors", type === t ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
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

      <div className={cn("grid lg:grid-cols-[1fr_380px]", full ? "lg:h-[calc(100svh-var(--map-top,11rem))]" : "lg:h-[560px]")}>
        {/* Карта */}
        <div
          ref={mapBoxRef}
          className={cn(
            "isolate",
            fullscreen
              ? // поверх шапки (z-40) и нижней навигации (z-50); элементы управления — внутри safe area
                "fixed inset-0 z-[60] h-[100dvh] w-full bg-canvas pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]"
              : full
                ? // телефон/планшет: доступная высота = экран − верх карты − нижняя навигация (4rem / 4.5rem) − safe area
                  "relative h-[calc(100svh-var(--map-top,24rem)-4rem-env(safe-area-inset-bottom))] min-h-[320px] md:h-[calc(100svh-var(--map-top,16rem)-4.5rem-env(safe-area-inset-bottom))] lg:h-auto"
                : "relative h-[420px] lg:h-auto",
          )}
        >
          <div className="relative h-full w-full overflow-hidden">
            {presetSettled ? (
              <MapErrorBoundary key={mapGen} onRetry={() => setMapGen((g) => g + 1)}>
                <LeafletMap
                locations={locations}
                selectedId={selectedId}
                dimmedIds={dimmedIds}
                onSelect={setSelectedId}
                onShowAds={showAds}
                onAreaChange={setBbox}
                focus={focus}
                onViewChange={rememberView}
              />
              </MapErrorBoundary>
            ) : (
              <div className="absolute inset-0 animate-pulse bg-ink-100" aria-busy="true" />
            )}
            {map.loading && (
              <div className="pointer-events-none absolute left-1/2 top-3 z-[1000] -translate-x-1/2" aria-busy="true">
                <span className="rounded-control bg-surface px-3 py-2 text-sm font-semibold shadow-card">Загрузка объявлений…</span>
              </div>
            )}
            {map.error != null && (
              <div className="absolute inset-x-3 top-3 z-[1000]">
                <ErrorState error={map.error} onRetry={map.reload} className="py-6" />
              </div>
            )}
            {map.data && locations.length === 0 && (
              <div className="pointer-events-none absolute inset-x-3 bottom-16 z-[1000] mx-auto max-w-sm rounded-control bg-surface/95 px-4 py-3 text-center text-sm font-semibold shadow-card">
                {filtering ? "В этой области по фильтрам ничего нет." : "В этой области пока нет групп с активными объявлениями."}
              </div>
            )}
            <div className={cn("absolute bottom-6 left-3 z-[1000] hidden", fullscreen ? "lg:block" : "sm:block")}>
              <MarkerLegend />
            </div>
            {/* Полноэкранный режим: кнопка в колонке управления справа (под масштабом) */}
            <button
              type="button"
              onClick={fullscreen ? exitFullscreen : enterFullscreen}
              aria-label={fullscreen ? "Выйти из полноэкранного режима" : "Развернуть карту на весь экран"}
              aria-pressed={fullscreen}
              title={fullscreen ? "Выйти из полноэкранного режима" : "На весь экран"}
              className="absolute right-[10px] top-[104px] z-[1000] grid h-[42px] w-[42px] place-items-center rounded-[12px] border border-ink-200 bg-surface text-ink-900 shadow-lift transition-colors hover:bg-ink-50"
            >
              <Icon name={fullscreen ? "shrink" : "expand"} size={20} />
            </button>
            {fullscreen && (
              <button
                type="button"
                onClick={exitFullscreen}
                className="absolute bottom-4 left-1/2 z-[1000] flex h-10 -translate-x-1/2 items-center gap-1.5 rounded-full bg-night/90 px-4 text-sm font-bold text-white shadow-lift backdrop-blur hover:bg-night"
              >
                <Icon name="x" size={16} /> Свернуть карту
              </button>
            )}
          </div>
        </div>

        {/* Панель объявлений */}
        <aside ref={asideRef} className="flex min-h-0 scroll-mt-4 flex-col border-t border-ink-200 lg:border-l lg:border-t-0">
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

/**
 * Ошибка карты (не загрузился чанк Leaflet, сбой инициализации) не роняет страницу:
 * вместо карты — сообщение и «Повторить», которое пересоздаёт карту без перезагрузки.
 */
class MapErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[map]", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="absolute inset-0 grid place-items-center bg-ink-100 p-6 text-center">
        <div>
          <p className="font-bold">Карта не загрузилась</p>
          <p className="mt-1 text-sm text-ink-500">Проверьте подключение к интернету и попробуйте ещё раз.</p>
          <button type="button" onClick={this.props.onRetry} className="mt-4 rounded-control bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-hover">
            Повторить
          </button>
        </div>
      </div>
    );
  }
}
