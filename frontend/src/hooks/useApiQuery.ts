"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type State<T> = { key: string; data?: T; error?: unknown };

/**
 * Загрузка данных в клиентском компоненте: loading / error / data + reload.
 * key — строка, описывающая запрос (параметры); при её смене запрос повторяется,
 * ответы устаревших запросов отбрасываются. key = null — запрос не выполняется.
 */
export function useApiQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const fetcherRef = useRef(fetcher);
  const [nonce, setNonce] = useState(0);
  const fullKey = key === null ? null : `${key}#${nonce}`;
  const [state, setState] = useState<State<T>>({ key: "" });

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (fullKey === null) return;
    let active = true;
    fetcherRef.current().then(
      (data) => active && setState({ key: fullKey, data }),
      (error: unknown) => active && setState({ key: fullKey, error }),
    );
    return () => {
      active = false;
    };
  }, [fullKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const settled = state.key === fullKey;
  return {
    data: settled ? state.data : undefined,
    error: settled ? state.error : undefined,
    loading: fullKey !== null && !settled,
    reload,
  };
}
