import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { getMapLocations } from "@/api/services";
import { type Bounds, countVisible, covers, emptyStore, isCovered, isKnown, type MarkerStore, mergeResponse, requestBounds, toBbox } from "@/features/map/markerStore";

/** Пауза после остановки карты перед запросом; при частых движениях подряд ждём не дольше MAX_WAIT_MS */
const DEBOUNCE_MS = 250;
const MAX_WAIT_MS = 1000;
/** Как часто проверять, не устарела ли видимая область, пока карта открыта */
const REFRESH_CHECK_MS = 15_000;
/** Паузы перед автоповтором после ошибки: сервер может «просыпаться» до минуты */
const RETRY_MS = [3_000, 8_000, 20_000, 30_000];
/** Больше запросов одновременно не держим. Отменяется промежуточный: самый старый ближе всех к ответу, и точки появляются даже при непрерывном движении */
const MAX_IN_FLIGHT = 2;

interface Flight {
  categoryId: string;
  area: Bounds;
  controller: AbortController;
}

/**
 * Точки видимой области карты. Запрос уходит, только если область (с запасом) не загружена, не устарела
 * и уже не запрашивается. Прежние точки остаются на карте, пока приходят новые; каждая категория хранится отдельно.
 */
export function useMapMarkers({ initial, categoryId, active }: { initial: Bounds; categoryId: string; active: boolean }) {
  const [visible, setVisible] = useState<Bounds>(initial);
  const [stores, setStores] = useState<Record<string, MarkerStore>>({});
  const [loading, setLoading] = useState(false);
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const flights = useRef<Flight[]>([]);
  const waitingSince = useRef<number | null>(null);

  const store = stores[categoryId] ?? emptyStore;

  const needsRequest = useEffectEvent(
    () => !isCovered(store, visible, Date.now()) && !flights.current.some((f) => f.categoryId === categoryId && covers(f.area, visible)),
  );

  const isFirst = useEffectEvent(() => store === emptyStore && flights.current.length === 0);

  const load = useEffectEvent(() => {
    waitingSince.current = null;
    const area = requestBounds(visible);
    if (!area || !needsRequest()) return setFailures(0);
    const flight: Flight = { categoryId, area, controller: new AbortController() };
    while (flights.current.length >= MAX_IN_FLIGHT) flights.current.pop()?.controller.abort();
    flights.current.push(flight);
    setLoading(true);

    const { signal } = flight.controller;
    const startedAt = Date.now();
    getMapLocations({ bbox: toBbox(area), categoryId: categoryId || undefined }, signal)
      .then((items) => {
        if (signal.aborted) return;
        setStores((all) => ({ ...all, [flight.categoryId]: mergeResponse(all[flight.categoryId] ?? emptyStore, area, items, startedAt) }));
        setFailures(0);
      })
      .catch(() => !signal.aborted && setFailures((n) => n + 1))
      .finally(() => {
        flights.current = flights.current.filter((f) => f !== flight);
        if (!signal.aborted) setLoading(flights.current.length > 0);
      });
  });

  // Движение карты, смена категории, возвращение на экран, повтор
  useEffect(() => {
    if (!active || !needsRequest()) {
      waitingSince.current = null;
      return;
    }
    const now = Date.now();
    waitingSince.current ??= now;
    // Первый запрос категории уходит сразу, дальше — с паузой после остановки карты
    const timer = setTimeout(load, isFirst() ? 0 : Math.max(0, Math.min(DEBOUNCE_MS, waitingSince.current + MAX_WAIT_MS - now)));
    return () => clearTimeout(timer);
  }, [visible, categoryId, active, attempt]);

  // Новые объявления появляются и на неподвижной карте
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(load, REFRESH_CHECK_MS);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    if (!active || failures === 0) return;
    const timer = setTimeout(load, RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]);
    return () => clearTimeout(timer);
  }, [active, failures]);

  // Ответ для прежней категории больше не нужен
  useEffect(
    () => () => {
      flights.current.forEach((f) => f.controller.abort());
      flights.current = [];
      setLoading(false);
      setFailures(0);
    },
    [categoryId],
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const count = countVisible(store.items, visible);
  return {
    items: store.items,
    /** Мест в видимой области (загружается область с запасом) */
    count,
    loading,
    failed: failures > 0 && !loading,
    /** Область загружена, и в ней действительно нет объявлений */
    empty: count === 0 && isKnown(store, visible),
    onBoundsChange: setVisible,
    retry,
  };
}
