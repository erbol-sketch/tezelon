"use client";

import { useBackendHealth, type BackendStatus as Status } from "@/hooks/useBackendHealth";

const LABELS: Record<Status, { text: string; color: string }> = {
  checking: { text: "Проверка…", color: "bg-gray-400" },
  online: { text: "Backend доступен", color: "bg-green-500" },
  degraded: { text: "Backend доступен, база данных недоступна", color: "bg-yellow-500" },
  offline: { text: "Backend недоступен", color: "bg-red-500" },
};

export default function BackendStatus() {
  const { text, color } = LABELS[useBackendHealth()];
  return (
    <p className="flex items-center gap-2 text-sm text-gray-600" role="status">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${color}`} aria-hidden />
      {text}
    </p>
  );
}
