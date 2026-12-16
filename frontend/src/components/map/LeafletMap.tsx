"use client";

/**
 * Интерактивная карта Leaflet + OpenStreetMap. Только клиент: подключается через next/dynamic (ssr: false),
 * т.к. Leaflet обращается к window при импорте.
 *
 * - Данные: группы/поверхности с активными объявлениями из GET /map/advertisements (передаются пропсом).
 * - Видимая область сообщается наверх как bbox с запасом: новый запрос нужен, только когда вид вышел за загруженную область.
 * - Близкие маркеры объединяются в кластеры (leaflet.markercluster), при приближении распадаются.
 */
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "./leaflet-map.css";
import { useEffect, useRef, useState } from "react";
import { Circle, CircleMarker, MapContainer, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { GeoError, getPosition } from "@/lib/geolocation";
import { type I18n, type MessageKey, placeName } from "@/i18n/shared";
import type { MapLocation } from "@/types/domain";

/** Центр по умолчанию — Ташкент (если геолокация недоступна или запрещена). */
export const TASHKENT: [number, number] = [41.2995, 69.2401];
const DEFAULT_ZOOM = 12;
const USER_ZOOM = 16;
const WORLD = L.latLngBounds([-85, -180], [85, 180]);

export type Focus = { lat: number; lng: number; zoom?: number };
type UserPos = { lat: number; lng: number; accuracy: number };

type Props = {
  locations: MapLocation[];
  selectedId?: string;
  /** Поверхности, не совпавшие с поиском — показываются приглушёнными. */
  dimmedIds: ReadonlySet<string>;
  onSelect: (id: string) => void;
  /** Кнопка «Все объявления» в попапе (по умолчанию — как выбор маркера). */
  onShowAds?: (id: string) => void;
  /** "minLng,minLat,maxLng,maxLat" — область, для которой нужны маркеры. */
  onAreaChange: (bbox: string) => void;
  /** Начальная точка (например, поверхность из ссылки) — тогда геолокация при открытии не запрашивается. */
  focus?: Focus;
  /** Текущий центр и масштаб после каждого перемещения — чтобы пересозданная карта открылась на том же месте. */
  onViewChange?: (view: Focus) => void;
};

export default function LeafletMap({ locations, selectedId, dimmedIds, onSelect, onShowAds, onAreaChange, focus, onViewChange }: Props) {
  const i18n = useI18n();
  const { t } = i18n;
  const [user, setUser] = useState<UserPos | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);

  return (
    <div className="relative h-full w-full">
    <MapContainer
      ref={setMap}
      center={focus ? [focus.lat, focus.lng] : TASHKENT}
      zoom={focus?.zoom ?? DEFAULT_ZOOM}
      minZoom={2}
      maxBounds={WORLD}
      maxBoundsViscosity={1}
      worldCopyJump={false}
      zoomControl={false}
      className="tz-map h-full w-full"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
        maxZoom={19}
        noWrap
      />
      <ZoomControl key={i18n.lang} position="topright" zoomInTitle={t("map.zoomIn")} zoomOutTitle={t("map.zoomOut")} />
      <AreaWatcher onAreaChange={onAreaChange} onViewChange={onViewChange} />
      <SizeWatcher />
      {!focus && <InitialLocate onLocated={setUser} onNotice={setNotice} />}
      <ClusterLayer locations={locations} selectedId={selectedId} dimmedIds={dimmedIds} onSelect={onSelect} onShowAds={onShowAds} />
      {user && (
        <>
          {user.accuracy > 0 && <Circle center={[user.lat, user.lng]} radius={user.accuracy} pathOptions={{ color: "#16a34a", weight: 1, fillOpacity: 0.12 }} />}
          <CircleMarker center={[user.lat, user.lng]} radius={8} pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#0f7a42", fillOpacity: 1 }} />
        </>
      )}
    </MapContainer>
      {map && <LocateButton map={map} onLocated={setUser} onNotice={setNotice} />}
      {notice && (
        <div className="absolute inset-x-3 top-3 z-[1000] mx-auto flex max-w-md items-start gap-2 rounded-control bg-surface/95 px-3 py-2.5 text-sm font-semibold text-ink-900 shadow-lift sm:right-auto sm:mx-0 sm:mr-16" role="status">
          <span className="flex-1">{t(notice)}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t("common.close")} className="text-ink-400 hover:text-ink-900">
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

// ── Область загрузки: bbox с запасом 50%; новый запрос только при выходе вида за загруженную область ──
const clampBounds = (b: L.LatLngBounds) =>
  L.latLngBounds([Math.max(-85, b.getSouth()), Math.max(-180, b.getWest())], [Math.min(85, b.getNorth()), Math.min(180, b.getEast())]);
const toBbox = (b: L.LatLngBounds) => [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(4)).join(",");

function AreaWatcher({ onAreaChange, onViewChange }: { onAreaChange: (bbox: string) => void; onViewChange?: (view: Focus) => void }) {
  const loaded = useRef<L.LatLngBounds | null>(null);
  const cb = useRef(onAreaChange);
  const viewCb = useRef(onViewChange);
  useEffect(() => {
    cb.current = onAreaChange;
    viewCb.current = onViewChange;
  });
  const update = (map: L.Map) => {
    const c = map.getCenter();
    viewCb.current?.({ lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    const view = clampBounds(map.getBounds());
    if (loaded.current?.contains(view)) return;
    loaded.current = clampBounds(map.getBounds().pad(0.5));
    cb.current(toBbox(loaded.current));
  };
  const map = useMapEvents({ moveend: () => update(map) });
  useEffect(() => {
    map.whenReady(() => update(map));
  }, [map]);
  return null;
}

// ── Геолокация при первом открытии: один запрос; отказ не блокирует карту (остаётся Ташкент) ──
function InitialLocate({ onLocated, onNotice }: { onLocated: (p: UserPos) => void; onNotice: (m: MessageKey) => void }) {
  const map = useMap();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (!navigator.geolocation) {
      onNotice("map.geoUnavailable");
      return;
    }
    let active = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return;
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        onLocated(p);
        map.setView([p.lat, p.lng], USER_ZOOM);
      },
      (e) => active && onNotice(e.code === e.PERMISSION_DENIED ? "map.geoDenied" : "map.geoFailed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
    return () => {
      active = false; // ответ после ухода со страницы игнорируется
    };
  }, [map, onLocated, onNotice]);
  return null;
}

// ── Кнопка «моё местоположение»: свежие координаты, перелёт, маркер и круг точности ──
function LocateButton({ map, onLocated, onNotice }: { map: L.Map; onLocated: (p: UserPos) => void; onNotice: (m: MessageKey | null) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const locate = () => {
    setBusy(true);
    onNotice(null);
    getPosition().then(
      (pos) => {
        if (!alive.current) return;
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        onLocated(p);
        map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), USER_ZOOM), { duration: 0.8 });
        setBusy(false);
      },
      (e: unknown) => {
        if (!alive.current) return;
        onNotice(e instanceof GeoError ? e.key : "geo.failed");
        setBusy(false);
      },
    );
  };
  return (
    <button
        type="button"
        onClick={locate}
        disabled={busy}
        aria-label={t("map.showMyLocation")}
        title={t("map.myLocation")}
        className="absolute right-3 top-1/2 z-[1000] grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-ink-200 bg-surface text-brand-700 shadow-lift transition-colors hover:bg-brand-50 disabled:text-ink-400"
      >
        <Icon name="crosshair" size={22} className={busy ? "animate-pulse" : undefined} />
      </button>
  );
}

// ── Маркеры с кластеризацией ──
const markerIcon = (l: MapLocation, selected: boolean, dimmed: boolean) =>
  L.divIcon({
    className: "",
    html: `<span class="tz-pin tz-pin--${l.markerColor ?? "neutral"}${selected ? " tz-pin--selected" : ""}${dimmed ? " tz-pin--dimmed" : ""}">${l.activeAdvertisementsCount}</span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text; // только textContent — данные пользователей не вставляются как HTML
  return node;
};

/** Содержимое попапа: название/идентификатор, количество, заполненность, последние объявления и переходы. */
function popupContent(l: MapLocation, { t }: I18n, onShowAds: () => void) {
  const root = el("div", "tz-popup");
  root.append(el("strong", "tz-popup__title", placeName(t, l.name)));
  root.append(el("span", "tz-popup__id", `ID ${l.locationId.slice(-6)}`));
  if (l.address) root.append(el("span", "tz-popup__muted", l.address));
  root.append(
    el("span", "tz-popup__count", t("map.popupCount", { ads: t("common.ads", { n: l.activeAdvertisementsCount }), used: l.activeAdvertisementsCount, max: l.maxAdvertisements })),
  );
  if (l.previews.length) {
    const list = el("ul", "tz-popup__list");
    for (const p of l.previews.slice(0, 3)) {
      const li = el("li", "");
      const a = el("a", "tz-popup__link", p.title);
      a.href = `/ads/${p._id}`;
      li.append(a);
      list.append(li);
    }
    root.append(list);
  }
  const actions = el("div", "tz-popup__actions");
  const show = el("button", "tz-popup__btn", t("map.allAds"));
  show.type = "button";
  show.addEventListener("click", onShowAds);
  const place = el("a", "tz-popup__btn tz-popup__btn--outline", t("map.postHere"));
  place.href = `/publish?surface=${l.locationId}`;
  actions.append(show, place);
  root.append(actions);
  return root;
}

/** Размер контейнера меняется без resize окна (полноэкранный режим, поворот) — Leaflet нужно пересчитать вид. */
function SizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const box = map.getContainer();
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    });
    ro.observe(box);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [map]);
  return null;
}

function ClusterLayer({ locations, selectedId, dimmedIds, onSelect, onShowAds }: Pick<Props, "locations" | "selectedId" | "dimmedIds" | "onSelect" | "onShowAds">) {
  const i18n = useI18n();
  const map = useMap();
  const groupRef = useRef<L.MarkerClusterGroup | null>(null);
  const markers = useRef(new Map<string, { marker: L.Marker; loc: MapLocation }>());
  const selectRef = useRef(onSelect);
  const showAdsRef = useRef(onShowAds);
  const i18nRef = useRef(i18n);
  const selectedRef = useRef(selectedId);
  useEffect(() => {
    selectRef.current = onSelect;
    showAdsRef.current = onShowAds;
    i18nRef.current = i18n;
    selectedRef.current = selectedId;
  });

  // Слой кластеров создаётся один раз на карту
  useEffect(() => {
    const group = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 50,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (cluster) => {
        const total = cluster.getAllChildMarkers().reduce((s, m) => s + ((m.options as { count?: number }).count ?? 0), 0);
        return L.divIcon({ className: "", html: `<span class="tz-cluster">${total}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] });
      },
    });
    map.addLayer(group);
    groupRef.current = group;
    return () => {
      map.removeLayer(group);
      groupRef.current = null;
    };
  }, [map]);

  // Маркеры пересоздаются только при новых данных или изменении поиска (не на каждый рендер)
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    group.clearLayers();
    markers.current.clear();
    const list = locations.map((l) => {
      const [lng, lat] = l.coordinates.coordinates;
      const marker = L.marker([lat, lng], {
        icon: markerIcon(l, l.locationId === selectedRef.current, dimmedIds.has(l.locationId)),
        title: placeName(i18n.t, l.name),
        keyboard: true,
        count: l.activeAdvertisementsCount,
      } as L.MarkerOptions & { count: number });
      marker.bindPopup(() => popupContent(l, i18nRef.current, () => (showAdsRef.current ?? selectRef.current)(l.locationId)), { minWidth: 220, maxWidth: 280 });
      marker.on("click", () => selectRef.current(l.locationId));
      markers.current.set(l.locationId, { marker, loc: l });
      return marker;
    });
    group.addLayers(list);
  }, [locations, dimmedIds, i18n]);

  // Выделение выбранного маркера — смена иконки без пересоздания слоя
  const prevSelected = useRef<string | undefined>(undefined);
  useEffect(() => {
    for (const id of [prevSelected.current, selectedId]) {
      const m = id ? markers.current.get(id) : undefined;
      if (m) m.marker.setIcon(markerIcon(m.loc, id === selectedId, dimmedIds.has(id!)));
    }
    prevSelected.current = selectedId;
  }, [selectedId, dimmedIds]);

  return null;
}
