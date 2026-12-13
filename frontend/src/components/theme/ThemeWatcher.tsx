"use client";

import { useEffect } from "react";
import { applyTheme, readTheme, subscribeTheme } from "@/lib/theme";

/** На всех страницах: досинхронизирует тему после загрузки и следит за системной темой и другими вкладками. */
export function ThemeWatcher() {
  useEffect(() => {
    applyTheme(readTheme());
    return subscribeTheme(() => {});
  }, []);
  return null;
}
