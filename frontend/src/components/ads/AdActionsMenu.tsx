"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { reportAvailability } from "@/i18n/shared/report";
import { cn } from "@/lib/cn";
import type { Advertisement } from "@/types/domain";
import { ReportAdDialog } from "./ReportAdDialog";

/**
 * Меню действий объявления («⋯»): «Пожаловаться». Показывается только для опубликованного чужого объявления;
 * гостю пункт ведёт ко входу с возвратом на объявление.
 */
export function AdActionsMenu({ ad, className }: { ad: Advertisement; className?: string }) {
  const { t } = useI18n();
  const { status, user } = useAuth();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportedId, setReportedId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (status === "loading") return null;
  const availability = reportAvailability(ad, user?._id);
  if (availability === "hidden") return null;
  const reported = reportedId === ad._id;

  return (
    <div ref={root} className={cn("relative", className)}>
      <button
        type="button"
        aria-label={t("reportForm.more")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => setOpen((v) => !v)}
        className="grid h-9 w-9 place-items-center rounded-full bg-surface/95 text-ink-500 shadow-card transition hover:scale-105 hover:text-ink-900"
      >
        <Icon name="dots" size={22} strokeWidth={3} />
      </button>
      {open && (
        <div id={`${id}-menu`} role="menu" className="absolute right-0 top-11 z-30 min-w-52 overflow-hidden rounded-control border border-ink-200 bg-surface py-1 shadow-card">
          {availability === "signIn" ? (
            <a role="menuitem" href={`/profile?next=${encodeURIComponent(`/ads/${ad._id}`)}`} className="flex h-11 items-center gap-2 px-3 text-sm font-semibold text-ink-900 hover:bg-ink-50">
              <Icon name="flag" size={18} className="text-danger-600" /> {t("reportForm.signIn")}
            </a>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled={reported}
              onClick={() => {
                setOpen(false);
                setReporting(true);
              }}
              className="flex h-11 w-full items-center gap-2 px-3 text-left text-sm font-semibold text-ink-900 hover:bg-ink-50 disabled:pointer-events-none disabled:text-ink-500"
            >
              <Icon name={reported ? "check" : "flag"} size={18} className={reported ? "text-success-600" : "text-danger-600"} />
              {reported ? t("reportForm.sent") : t("reportForm.action")}
            </button>
          )}
        </div>
      )}
      {reporting && <ReportAdDialog advertisementId={ad._id} onSent={() => setReportedId(ad._id)} onClose={() => setReporting(false)} />}
    </div>
  );
}
