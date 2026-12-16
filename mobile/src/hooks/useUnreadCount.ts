import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { getUnreadCount } from "@/api/services";
import { useAuth } from "@/hooks/useAuth";

/** Число непрочитанных уведомлений: при фокусе экрана, возвращении из фона и раз в минуту. */
export function useUnreadCount() {
  const { status } = useAuth();
  const [count, setCount] = useState(0);
  const enabled = status === "authenticated";

  const refresh = useCallback(() => {
    if (!enabled) return;
    getUnreadCount()
      .then(setCount)
      .catch(() => undefined);
  }, [enabled]);

  useFocusEffect(refresh);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled, refresh]);

  return enabled ? count : 0;
}
