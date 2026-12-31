"use client";

import { useBackendHealth, type BackendStatus as Status } from "@/hooks/useBackendHealth";
import { useI18n } from "@/i18n";

const COLOR: Record<Status, string> = { checking: "bg-ink-400", online: "bg-brand-500", degraded: "bg-signal-500", offline: "bg-danger-600" };

export default function BackendStatus() {
  const { t } = useI18n();
  const status = useBackendHealth();
  return (
    <p className="flex items-center gap-2 text-sm text-ink-500" role="status">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR[status]}`} aria-hidden />
      {t(`health.${status}`)}
    </p>
  );
}
