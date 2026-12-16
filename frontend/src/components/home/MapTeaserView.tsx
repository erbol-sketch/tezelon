"use client";

import Link from "next/link";
import { CityMap } from "@/components/map/CityMap";
import { MarkerLegend } from "@/components/map/SurfaceMarker";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";
import { makeProjector } from "@/lib/geo";
import type { MapLocation } from "@/types/domain";

const DOT = { neutral: "bg-load-neutral", green: "bg-load-green", orange: "bg-load-orange", red: "bg-load-red" } as const;

export function MapTeaserView({ locations }: { locations: MapLocation[] }) {
  const { t } = useI18n();
  const total = locations.reduce((n, s) => n + s.activeAdvertisementsCount, 0);
  const project = makeProjector(locations.map((l) => l.coordinates.coordinates));

  return (
    <section className="grid overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card md:grid-cols-[1fr_1.3fr]">
      <div className="flex flex-col justify-center gap-4 p-5 sm:p-6 lg:p-8">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
          <Icon name="pin" size={14} /> {t("home.teaserBadge")}
        </span>
        <h2 className="text-xl font-extrabold leading-tight tracking-tight sm:text-2xl">{t("home.teaserTitle")}</h2>
        <p className="text-sm text-ink-500">
          {locations.length ? `${t("home.teaserCount", { surfaces: t("common.surfaces", { n: locations.length }), ads: t("common.ads", { n: total }) })} ` : ""}
          {t("home.teaserText")}
        </p>
        <ButtonLink href="/map" size="lg" className="w-full sm:w-fit">
          <Icon name="map" size={18} /> {t("home.openMap")}
        </ButtonLink>
      </div>
      <Link href="/map" aria-label={t("home.openMapLabel")} className="relative block h-56 sm:h-64 md:h-auto md:min-h-72">
        <CityMap />
        {locations.map((l) => {
          const { x, y } = project(l.coordinates.coordinates);
          return l.markerColor ? (
            <span
              key={l.locationId}
              style={{ left: `${x}%`, top: `${y}%` }}
              className={cn("absolute grid h-7 min-w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white px-1 text-xs font-extrabold text-white shadow-lift", DOT[l.markerColor])}
            >
              {l.activeAdvertisementsCount}
            </span>
          ) : null;
        })}
        <MarkerLegend className="absolute bottom-3 left-3 right-3 hidden sm:flex sm:right-auto" />
      </Link>
    </section>
  );
}
