"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { errorMessage, type Message, placeName } from "@/i18n/shared";
import { listPendingLocations, setLocationDecision, type PendingLocation } from "@/services/admin.service";
import type { SurfaceType } from "@/types/domain";

const PAGE_SIZE = 20;

/** Поверхности на подтверждении: GET /admin/locations/pending, PATCH /admin/locations/:id/approve|reject. */
export function LocationsQueue() {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<Message | null>(null);
  const q = useApiQuery(`admin:locations:${page}`, () => listPendingLocations(page, PAGE_SIZE));

  const [shown, setShown] = useState<{ source?: typeof q.data; data?: typeof q.data }>({});
  if (q.data && q.data !== shown.source) setShown({ source: q.data, data: q.data });
  const data = shown.data;
  const totalPages = data?.meta?.totalPages ?? 1;
  if (data && data.items.length === 0 && page > 1 && !q.loading) setPage(page - 1);

  return (
    <section aria-labelledby="locations-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="locations-title" className="text-lg font-extrabold">
          {t("admin.statLocations")}{data ? ` · ${data.meta?.total ?? data.items.length}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={q.reload} disabled={q.loading}>
          {q.loading ? t("common.refreshing") : t("common.refresh")}
        </Button>
      </div>
      {flash && (
        <div className="mb-3">
          <Alert tone="success">{t(flash.key, flash.params)}</Alert>
        </div>
      )}
      {!data && q.loading && <div className="h-48 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {q.error != null && <ErrorState error={q.error} onRetry={q.reload} className="mb-3" />}
      {data && data.items.length === 0 && page === 1 && <EmptyState icon="pin" title={t("admin.queueEmpty")} text={t("loc.empty")} />}
      {data && data.items.length > 0 && (
        <ul className="space-y-3" aria-busy={q.loading}>
          {data.items.map((l) => (
            <li key={l._id}>
              <LocationCard
                location={l}
                onDone={(text) => {
                  setFlash(text);
                  q.reload();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm font-semibold">
          <Button variant="outline" size="sm" disabled={page <= 1 || q.loading} onClick={() => setPage(page - 1)}>
            ← {t("common.back")}
          </Button>
          <span className="text-ink-500">
            {t("common.pageOf", { page, total: totalPages })}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages || q.loading} onClick={() => setPage(page + 1)}>
            {t("common.next")} →
          </Button>
        </div>
      )}
    </section>
  );
}

function LocationCard({ location: l, onDone }: { location: PendingLocation; onDone: (message: Message) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [confirmReject, setConfirmReject] = useState(false);
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [lng, lat] = l.coordinates.coordinates;
  const coords = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

  const run = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setError(null);
    try {
      await setLocationDecision(l._id, decision);
      onDone({ key: decision === "approve" ? "loc.approved" : "loc.rejected", params: { name: placeName(t, l.name) } });
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  };

  return (
    <article className="rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-5" aria-labelledby={`loc-${l._id}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone="brand">{t(`surface.${l.surfaceType as SurfaceType}`)}</Badge>
        {l.kind === "group" && <Badge>{t("loc.group")}</Badge>}
        <span className="text-ink-500">{i18n.date(l.createdAt)} · {t("loc.upTo", { n: l.maxAdvertisements })}</span>
      </div>
      <h3 id={`loc-${l._id}`} className="mt-2 break-words text-lg font-extrabold leading-snug">
        {placeName(t, l.name)}
      </h3>
      {l.address && <p className="text-sm text-ink-500">{l.address}</p>}
      {l.description && <p className="mt-1 whitespace-pre-line break-words text-sm text-ink-700">{l.description}</p>}
      <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold text-ink-500">{t("ad.author")}</dt>
          <dd>{l.createdBy ? `${l.createdBy.name || l.createdBy.username} @${l.createdBy.username}` : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-ink-500">{t("loc.coords")}</dt>
          <dd className="tabular-nums">
            {coords}{" "}
            <a
              href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`}
              target="_blank"
              rel="noreferrer"
              className="ml-1 text-xs font-semibold text-brand-700 underline"
            >
              {t("loc.onOsm")}
            </a>
          </dd>
        </div>
      </dl>
      <div className="mt-3 space-y-2">
        {error != null && <Alert>{errorMessage(error, t, "admin")}</Alert>}
        {confirmReject ? (
          <div className="flex flex-wrap items-center gap-2 rounded-control border border-ink-200 bg-ink-50 p-3 text-sm">
            <span className="mr-auto font-semibold">{t("loc.rejectTitle")} {t("loc.rejectText", { name: placeName(t, l.name) })}</span>
            <Button variant="danger" size="sm" onClick={() => void run("reject")} disabled={busy !== null}>
              {busy === "reject" ? t("admin.rejecting") : t("admin.reject")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmReject(false)} disabled={busy !== null}>
              {t("common.cancel")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void run("approve")} disabled={busy !== null}>
              <Icon name="check" size={16} /> {busy === "approve" ? t("admin.confirming") : t("admin.confirm")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmReject(true)} disabled={busy !== null}>
              <Icon name="x" size={16} /> {t("admin.rejectMore")}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
