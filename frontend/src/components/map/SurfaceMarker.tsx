"use client";

import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import type { MarkerColor } from "@/types/domain";

const FILL: Record<MarkerColor, string> = {
  neutral: "bg-load-neutral",
  green: "bg-load-green",
  orange: "bg-load-orange",
  red: "bg-load-red",
};

/** Маркер физической поверхности: цвет = загрузка (markerColor от backend), число = активные объявления. */
export function SurfaceMarker({
  name,
  count,
  color,
  x,
  y,
  selected,
  dimmed,
  onSelect,
}: {
  name: string;
  count: number;
  color: MarkerColor | null;
  x: number;
  y: number;
  selected: boolean;
  dimmed: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const fill = FILL[color ?? "neutral"];
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={t("map.markerLabel", { name, ads: t("common.ads", { n: count }) })}
      style={{ left: `${x}%`, top: `${y}%` }}
      className={cn(
        "group absolute -translate-x-1/2 -translate-y-full transition-[opacity,transform] duration-200",
        selected ? "z-20 scale-125" : "z-10 hover:z-20 hover:scale-110",
        dimmed && !selected && "opacity-35",
      )}
    >
      <span className={cn("relative grid h-9 min-w-9 place-items-center rounded-full border-[3px] border-white px-1.5 text-sm font-extrabold text-white shadow-lift", fill, selected && "ring-4 ring-signal-400")}>
        {count}
        <span className={cn("absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b-[3px] border-r-[3px] border-white", fill)} />
      </span>
      <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-night px-2 py-1 text-xs font-semibold text-white group-hover:block group-focus-visible:block">
        {name}
      </span>
    </button>
  );
}

export const LOAD_LEGEND: Array<{ color: MarkerColor; label: string }> = [
  { color: "neutral", label: "1–2" },
  { color: "green", label: "3–5" },
  { color: "orange", label: "6–10" },
  { color: "red", label: "11–20" },
];

export function MarkerLegend({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-surface/95 px-3 py-2 text-xs font-semibold text-ink-700 shadow-card", className)}>
      <span className="text-ink-500">{t("map.legend")}</span>
      {LOAD_LEGEND.map((l) => (
        <span key={l.color} className="inline-flex items-center gap-1">
          <span className={cn("h-2.5 w-2.5 rounded-full", FILL[l.color])} /> {l.label}
        </span>
      ))}
    </div>
  );
}
