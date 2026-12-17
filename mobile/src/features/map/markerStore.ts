import type { MapLocation } from "@/types/domain";

/**
 * Накопленные точки карты для одной категории и область, для которой они загружены.
 * Чистые функции без React и сети — проверяются unit-тестами.
 */

/** Видимая область: [запад, юг, восток, север] */
export type Bounds = [west: number, south: number, east: number, north: number];

export const MAP_RULES = {
  /** Запас вокруг видимой области: доля её размера с каждой стороны. Небольшой сдвиг карты не требует запроса */
  padding: 0.5,
  /** Область шире этого (°) запасом не расширяем: на мелком масштабе ответ и так большой */
  maxPaddedSpan: 20,
  /** Загруженная область считается актуальной столько, потом обновляется */
  freshMs: 60_000,
  /** Точки вне последних ответов хранятся не дольше этого */
  keepMs: 5 * 60_000,
  /** Backend отдаёт не больше стольких мест: полный ответ означает, что показано не всё */
  serverLimit: 1000,
  /** Больше точек на карте не держим — лишние (самые далёкие) отбрасываются */
  maxItems: 1000,
} as const;

interface Entry {
  item: MapLocation;
  /** Время отправки запроса, который вернул эту точку */
  at: number;
}

interface Area {
  bounds: Bounds;
  at: number;
  /** Ответ упёрся в лимит backend */
  partial: boolean;
}

export interface MarkerStore {
  entries: ReadonlyMap<string, Entry>;
  areas: readonly Area[];
  /** Тот же массив, пока точки не изменились: карта не перестраивает источник и кластеры зря */
  items: MapLocation[];
}

export const emptyStore: MarkerStore = { entries: new Map(), areas: [], items: [] };

const clamp = (n: number, lim: number) => Math.max(-lim, Math.min(lim, n));
const clampBounds = ([w, s, e, n]: Bounds): Bounds => [clamp(w, 180), clamp(s, 90), clamp(e, 180), clamp(n, 90)];

const contains = (outer: Bounds, inner: Bounds) => outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
/** Входит ли видимая область в загружаемую */
export const covers = (area: Bounds, visible: Bounds) => contains(area, clampBounds(visible));
const inside = (b: Bounds, [lng, lat]: [number, number]) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];

/** Область запроса: видимая область с запасом. null — область вырождена (карта ещё не измерена). */
export function requestBounds(visible: Bounds): Bounds | null {
  const [w, s, e, n] = clampBounds(visible);
  if (![w, s, e, n].every(Number.isFinite) || e - w < 1e-6 || n - s < 1e-6) return null;
  const pad = (size: number) => (size * (1 + 2 * MAP_RULES.padding) <= MAP_RULES.maxPaddedSpan ? size * MAP_RULES.padding : 0);
  return clampBounds([w - pad(e - w), s - pad(n - s), e + pad(e - w), n + pad(n - s)]);
}

export const toBbox = (b: Bounds) => b.map((n) => n.toFixed(5)).join(",");

/** Есть ли свежие данные для всей видимой области. Неполный ответ годится только для той же области. */
export function isCovered(store: MarkerStore, visible: Bounds, now: number): boolean {
  const v = clampBounds(visible);
  return store.areas.some((a) => now - a.at < MAP_RULES.freshMs && contains(a.bounds, v) && (!a.partial || a.bounds[2] - a.bounds[0] <= (v[2] - v[0]) * (1 + 2 * MAP_RULES.padding) * 1.1));
}

const same = (a: MapLocation, b: MapLocation) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Добавить ответ для области. Внутри области ответ — истина (исчезнувшие точки удаляются),
 * снаружи остаются прежние точки, пока не устареют. Ответы могут прийти не по порядку: данные более
 * нового запроса старым ответом не перезаписываются. Точка хранится по locationId, поэтому дублей нет.
 */
export function mergeResponse(store: MarkerStore, bounds: Bounds, received: MapLocation[], at: number): MarkerStore {
  const partial = received.length >= MAP_RULES.serverLimit;
  const entries = new Map<string, Entry>();
  for (const [id, e] of store.entries) {
    const replaced = e.at <= at && inside(bounds, e.item.coordinates.coordinates);
    if (!replaced && at - e.at < MAP_RULES.keepMs) entries.set(id, e);
  }
  for (const item of received) {
    const old = store.entries.get(item.locationId);
    if (old && old.at > at) continue;
    entries.set(item.locationId, { item: old && same(old.item, item) ? old.item : item, at });
  }

  if (entries.size > MAP_RULES.maxItems) {
    const [cx, cy] = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
    const far = ({ item }: Entry) => Math.hypot(item.coordinates.coordinates[0] - cx, item.coordinates.coordinates[1] - cy);
    const extra = [...entries].sort((a, b) => far(b[1]) - far(a[1])).slice(0, entries.size - MAP_RULES.maxItems);
    extra.forEach(([id]) => entries.delete(id));
  }

  // Область, часть точек которой отброшена по лимиту, больше не считается загруженной
  const dropped = [...store.entries.values()].filter((e) => !entries.has(e.item.locationId) && !inside(bounds, e.item.coordinates.coordinates));
  const areas = store.areas.filter((a) => at - a.at < MAP_RULES.freshMs && !contains(bounds, a.bounds) && !dropped.some((e) => inside(a.bounds, e.item.coordinates.coordinates)));

  // Стабильный порядок: повторный ответ с теми же данными не меняет массив
  const list = [...entries.values()].map((e) => e.item).sort((a, b) => (a.locationId < b.locationId ? -1 : 1));
  const unchanged = list.length === store.items.length && list.every((item, i) => item === store.items[i]);
  return { entries, areas: [...areas, { bounds, at, partial }], items: unchanged ? store.items : list };
}

export const countVisible = (items: MapLocation[], visible: Bounds) => items.reduce((n, l) => n + (inside(visible, l.coordinates.coordinates) ? 1 : 0), 0);

/** Загружалась ли видимая область (пусть и давно): только тогда можно честно сказать «здесь пусто». */
export const isKnown = (store: MarkerStore, visible: Bounds) => store.areas.some((a) => covers(a.bounds, visible));
