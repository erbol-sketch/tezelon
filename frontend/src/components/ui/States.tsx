"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n";
import { errorMessage } from "@/i18n/shared";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";

/** Сетка карточек-скелетонов на время загрузки. */
export function CardGridSkeleton({ count = 8, className }: { count?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4", className)} aria-busy="true" aria-label={t("common.loading")}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-card border border-ink-200 bg-surface">
          <div className="aspect-[4/3] animate-pulse bg-ink-100" />
          <div className="space-y-2 p-4">
            <div className="h-3 w-1/3 animate-pulse rounded bg-ink-100" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-ink-100" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-ink-100" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function EmptyState({ icon = "search", title, text, action }: { icon?: IconName; title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-ink-300 bg-surface px-6 py-12 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-brand-700">
        <Icon name={icon} size={28} />
      </span>
      <h2 className="mt-4 text-lg font-extrabold">{title}</h2>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const { t } = useI18n();
  return (
    <div role="alert" className={cn("flex flex-col items-center rounded-card border border-danger-600/30 bg-surface px-6 py-10 text-center", className)}>
      <span className="grid h-12 w-12 place-items-center rounded-full bg-danger-50 text-danger-600">
        <Icon name="x" size={24} />
      </span>
      <p className="mt-3 font-bold">{t("error.loadTitle")}</p>
      <p className="mt-1 max-w-sm text-sm text-ink-500">{errorMessage(error, t)}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-control border border-ink-200 px-4 py-2 text-sm font-semibold hover:bg-ink-50">
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function Alert({ tone = "error", children }: { tone?: "error" | "success" | "info"; children: ReactNode }) {
  const tones = {
    error: "border-danger-600/30 bg-danger-50 text-danger-800",
    success: "border-brand-200 bg-brand-50 text-brand-700",
    info: "border-ink-200 bg-ink-50 text-ink-700",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-control border px-3 py-2.5 text-sm", tones[tone])}>
      {children}
    </div>
  );
}
