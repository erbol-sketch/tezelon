import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import type { Paged } from "@/api/services";
import { useQuery } from "./useQuery";

/** Обновить данные при возвращении на экран (первое открытие загружает их и так). */
export function useRefetchOnReturn(refetch: () => void) {
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) refetch();
      seen.current = true;
    }, [refetch]),
  );
}

/**
 * Постраничный список. Страницы не склеиваются: после обработки элемента очередь сдвигается,
 * и бесконечная прокрутка пропускала бы записи. key описывает фильтр — при его смене снова первая страница.
 */
export function usePagedQuery<T>(key: string, fetchPage: (page: number, signal: AbortSignal) => Promise<Paged<T>>) {
  const [position, setPosition] = useState({ key, page: 1 });
  const page = position.key === key ? position.page : 1;
  const fullKey = `${key}:${page}`;
  const q = useQuery(fullKey, async (signal) => ({ ...(await fetchPage(page, signal)), fullKey }));
  // useQuery держит прежний ответ до прихода нового — чужую страницу или фильтр не показываем
  const data = q.data?.fullKey === fullKey ? q.data : undefined;

  // Последний элемент страницы обработан — переходим на предыдущую
  if (data && data.items.length === 0 && page > 1) setPosition({ key, page: page - 1 });

  useRefetchOnReturn(q.refetch);

  return {
    items: data?.items ?? [],
    loaded: !!data,
    total: data?.meta?.total,
    page,
    totalPages: data?.meta?.totalPages ?? 1,
    setPage: (next: number) => setPosition({ key, page: next }),
    error: q.error,
    refreshing: q.refreshing,
    refetch: q.refetch,
  };
}

export type PagedQuery<T> = ReturnType<typeof usePagedQuery<T>>;
