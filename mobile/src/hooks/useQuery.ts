import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ApiError } from "@/api/client";

interface QueryState<T> {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  refreshing: boolean;
  /** Повторить запрос (кнопка «Повторить», pull-to-refresh) */
  refetch: () => void;
}

/**
 * Простой запрос к API с отменой при размонтировании и смене ключа.
 * key — сериализуемый ключ; null — запрос не выполняется (например, гость).
 */
export function useQuery<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>): QueryState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<ApiError | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Всегда вызываем актуальный fetcher, не делая его зависимостью эффекта
  const run = useEffectEvent((signal: AbortSignal) => fetcher(signal));

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    run(controller.signal)
      .then((d) => {
        if (controller.signal.aborted) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setError(e instanceof ApiError ? e : new ApiError(0, "Unexpected error", "UNKNOWN"));
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setRefreshing(false);
      });
    return () => controller.abort();
  }, [key, attempt]);

  const refetch = useCallback(() => {
    setRefreshing(true);
    setError(null);
    setAttempt((a) => a + 1);
  }, []);

  return { data, error, loading: key !== null && data === undefined && error === null, refreshing, refetch };
}
