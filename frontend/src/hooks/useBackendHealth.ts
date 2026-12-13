"use client";

import { useEffect, useState } from "react";
import { getHealth } from "@/services/health.service";

export type BackendStatus = "checking" | "online" | "degraded" | "offline";

/** Проверяет доступность backend из браузера (заодно проверяет CORS). */
export function useBackendHealth(): BackendStatus {
  const [status, setStatus] = useState<BackendStatus>("checking");

  useEffect(() => {
    let active = true;
    getHealth()
      .then((h) => active && setStatus(h.database === "connected" ? "online" : "degraded"))
      .catch(() => active && setStatus("offline"));
    return () => {
      active = false;
    };
  }, []);

  return status;
}
