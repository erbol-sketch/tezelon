"use client";

import Link from "next/link";
import { useState } from "react";
import { AdImage } from "@/components/ads/AdImage";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { errorMessage, type Message, type MessageKey } from "@/i18n/shared";
import { isReportFinal } from "@/i18n/shared/report";
import { cn } from "@/lib/cn";
import { getReport, listReports, type Report, type ReportStatus, reviewReport, type ReviewReportInput } from "@/services/admin.service";

const PAGE_SIZE = 20;
const NOTE_MAX = 500;

const STATUS_TONE: Record<ReportStatus, "signal" | "neutral" | "success"> = { pending: "signal", reviewed: "neutral", resolved: "success", rejected: "neutral" };
const FILTERS: Array<ReportStatus | ""> = ["", "pending", "reviewed", "resolved", "rejected"];

/** Действие администратора: смена статуса жалобы и, для remove, удаление объявления. */
type Action = "review" | "reject" | "remove" | "confirm";
const ACTION: Record<Action, { input: Pick<ReviewReportInput, "status" | "removeAdvertisement">; label: MessageKey; done: MessageKey }> = {
  review: { input: { status: "reviewed" }, label: "report.actReview", done: "report.doneReviewed" },
  reject: { input: { status: "rejected" }, label: "report.actReject", done: "report.doneRejected" },
  remove: { input: { status: "resolved", removeAdvertisement: true }, label: "report.actRemove", done: "report.doneRemoved" },
  confirm: { input: { status: "resolved" }, label: "report.actConfirm", done: "report.done" },
};

const adIsLive = (r: Report) => !!r.advertisement && (r.advertisement.status === "active" || r.advertisement.status === "pending");

/** Доступные действия: окончательные решения (resolved, rejected) не меняются — backend вернёт 409. */
const actionsFor = (r: Report): Action[] => {
  if (isReportFinal(r.status)) return [];
  const resolve: Action = adIsLive(r) ? "remove" : "confirm";
  return r.status === "pending" ? ["review", "reject", resolve] : ["reject", resolve];
};

/** Жалобы: GET /admin/reports (фильтр по статусу), подробности GET /admin/reports/:id, решение PATCH /admin/reports/:id. */
export function ReportsView() {
  const { t } = useI18n();
  const [status, setStatus] = useState<ReportStatus | "">("pending");
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<Message | null>(null);
  const q = useApiQuery(`admin:reports:${status}:${page}`, () => listReports({ status: status || undefined, page, limit: PAGE_SIZE }));

  const [shown, setShown] = useState<{ source?: typeof q.data; data?: typeof q.data; key?: string }>({});
  if (q.data && q.data !== shown.source) setShown({ source: q.data, data: q.data, key: status });
  // При смене фильтра прежний список не показываем — он относится к другому статусу
  const data = shown.key === status ? shown.data : undefined;
  const totalPages = data?.meta?.totalPages ?? 1;
  if (data && data.items.length === 0 && page > 1 && !q.loading) setPage(page - 1);

  const pickStatus = (s: ReportStatus | "") => {
    setStatus(s);
    setPage(1);
    setFlash(null);
  };

  return (
    <section aria-labelledby="reports-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="reports-title" className="text-lg font-extrabold">
          {t("admin.reports")}{data ? ` · ${data.meta?.total ?? data.items.length}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={q.reload} disabled={q.loading}>
          {q.loading ? t("common.refreshing") : t("common.refresh")}
        </Button>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-control bg-ink-100 p-1 [scrollbar-width:none]" role="group" aria-label={t("report.statusLabel")}>
        {FILTERS.map((s) => (
          <button
            key={s || "all"}
            type="button"
            aria-pressed={status === s}
            onClick={() => pickStatus(s)}
            className={cn("h-8 shrink-0 rounded-md px-3 text-xs font-bold transition-colors", status === s ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
          >
            {t(s ? `report.many.${s}` : "common.all")}
          </button>
        ))}
      </div>

      {flash && (
        <div className="mb-3">
          <Alert tone="success">{t(flash.key, flash.params)}</Alert>
        </div>
      )}
      {!data && q.loading && <div className="h-48 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {q.error != null && <ErrorState error={q.error} onRetry={q.reload} className="mb-3" />}
      {data && data.items.length === 0 && page === 1 && (
        <EmptyState icon="flag" title={t("report.none")} text={status ? t("report.noneIn", { name: t(`report.many.${status}`) }) : t("report.noneAll")} />
      )}
      {data && data.items.length > 0 && (
        <ul className="space-y-3" aria-busy={q.loading}>
          {data.items.map((r) => (
            <li key={r._id}>
              <ReportCard
                report={r}
                onDone={(text) => {
                  setFlash(text);
                  q.reload();
                }}
                onStale={q.reload}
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

function ReportCard({ report: r, onDone, onStale }: { report: Report; onDone: (message: Message) => void; onStale: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [details, setDetails] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ad = r.advertisement;
  const owner = r.advertisementOwner ?? ad?.user ?? null;
  const image = ad?.imageUrl ?? ad?.captureImage?.url;
  const actions = actionsFor(r);

  const start = (a: Action) => {
    setAction(a);
    setNote("");
    setError(null);
  };

  const submit = async () => {
    if (!action || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await reviewReport(r._id, { ...ACTION[action].input, resolutionNote: note.trim() || undefined });
      onDone({ key: action === "remove" && res.advertisementAlreadyInactive ? "report.doneNotActive" : ACTION[action].done });
    } catch (e) {
      setError(e);
      setBusy(false);
      onStale();
    }
  };

  const placeholder = (
    <div className="grid h-20 w-20 shrink-0 place-items-center rounded-control bg-ink-100 text-ink-400">
      <Icon name="image" size={24} />
    </div>
  );

  return (
    <article className="rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={STATUS_TONE[r.status]}>{t(`report.${r.status}`)}</Badge>
        <Badge tone="brand">{t(`report.reason.${r.reason}`)}</Badge>
        <span className="text-ink-500">
          {t("report.dateFrom", { date: i18n.date(r.createdAt), user: r.reportedBy ? `@${r.reportedBy.username}` : "—" })}
        </span>
      </div>

      <div className="mt-3 flex gap-3">
        {image ? <AdImage src={image} alt={ad?.title ?? ""} sizes="80px" className="h-20 w-20 shrink-0 rounded-control" fallback={placeholder} /> : placeholder}
        <div className="min-w-0 flex-1">
          {ad ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/ads/${ad._id}`} target="_blank" className="min-w-0 break-words font-extrabold text-ink-900 hover:text-brand-700 hover:underline">
                {ad.title}
              </Link>
              <StatusBadge status={ad.status} />
            </div>
          ) : (
            <span className="text-sm text-ink-500">{t("ad.deleted")}</span>
          )}
          <p className="mt-1 text-xs text-ink-500">
            {t("report.author", { user: owner ? `@${owner.username}` : "—" })}
            {ad?.reportsCount ? ` · ${t("report.adReports", { n: ad.reportsCount })}` : ""}
          </p>
          <p className="text-xs text-ink-500">{t("report.reporter", { user: r.reportedBy ? `@${r.reportedBy.username}` : "—" })}</p>
          <p className="mt-0.5 text-xs text-ink-400">ID: {ad?._id ?? "—"}</p>
        </div>
      </div>

      <p className={cn("mt-3 whitespace-pre-line break-words text-sm", r.description ? "text-ink-700" : "text-ink-400")}>{r.description || t("report.noComment")}</p>

      {r.status !== "pending" && (r.resolutionNote || r.reviewedAt) && (
        <p className="mt-2 text-xs text-ink-500">
          {r.reviewedAt ? t("report.decisionOn", { date: i18n.date(r.reviewedAt) }) : t("report.decision")}
          {r.reviewedBy ? ` · @${r.reviewedBy.username}` : ""}
          {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
        </p>
      )}
      {r.advertisementRemoved && <p className="mt-1 text-xs font-semibold text-danger-600">{t("report.adRemoved")}</p>}
      {isReportFinal(r.status) && <p className="mt-1 text-xs text-ink-500">{t("report.final")}</p>}

      {details && <ReportDetailsBlock id={r._id} />}

      {action ? (
        <form
          className={cn("mt-3 space-y-3 rounded-control border p-3", action === "remove" ? "border-danger-600/40 bg-danger-50" : "border-ink-200 bg-ink-50")}
          role={action === "remove" ? "alertdialog" : undefined}
          aria-label={action === "remove" ? t("report.removeTitle") : t(ACTION[action].label)}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-sm font-bold">{action === "remove" ? t("report.removeTitle") : t(ACTION[action].label)}</p>
          {action === "remove" && <p className="text-sm text-ink-700">{t("report.removeText", { title: ad?.title ?? "" })}</p>}
          {action === "confirm" && <p className="text-sm text-ink-700">{t("report.actConfirmNote")}</p>}
          <div>
            <label htmlFor={`note-${r._id}`} className="text-sm font-bold">
              {t("report.note", { now: note.length, max: NOTE_MAX })}
            </label>
            <textarea
              id={`note-${r._id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={NOTE_MAX}
              rows={2}
              disabled={busy}
              className="mt-1 w-full rounded-control border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 focus:border-brand-500 focus:outline-none"
            />
            {action === "remove" && <p className="mt-1 text-xs text-ink-500">{t("report.removeNote")}</p>}
          </div>
          {error != null && <Alert>{errorMessage(error, t, "admin")}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant={action === "remove" ? "danger" : "primary"} disabled={busy} aria-busy={busy}>
              <Icon name="check" size={16} /> {busy ? t("common.saving") : action === "remove" ? t("report.removeConfirm") : t(ACTION[action].label)}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAction(null)} disabled={busy}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a} size="sm" variant={a === "remove" ? "danger" : a === "review" ? "primary" : "outline"} onClick={() => start(a)}>
              {t(ACTION[a].label)}
            </Button>
          ))}
          <Button size="sm" variant="ghost" aria-expanded={details} onClick={() => setDetails(!details)}>
            <Icon name={details ? "chevronDown" : "chevronRight"} size={16} /> {details ? t("report.hideDetails") : t("report.details")}
          </Button>
          {ad && (
            <Link href={`/ads/${ad._id}`} target="_blank" className="inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-sm font-semibold text-ink-700 hover:bg-ink-100">
              <Icon name="eye" size={16} /> {t("report.openAd")}
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

function ReportDetailsBlock({ id }: { id: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const q = useApiQuery(`admin:report:${id}`, () => getReport(id));
  if (q.loading && !q.data) return <div className="mt-3 h-24 animate-pulse rounded-control bg-ink-100" aria-busy="true" />;
  if (q.error != null) return <ErrorState error={q.error} onRetry={q.reload} className="mt-3" />;
  const d = q.data;
  if (!d) return null;
  const ad = d.advertisement;

  return (
    <div className="mt-3 space-y-3 rounded-control border border-ink-200 bg-ink-50 p-3 text-sm">
      {ad && (
        <div>
          <h3 className="font-bold">{t("report.adContent")}</h3>
          <p className="mt-1 break-words font-semibold text-ink-900">{ad.title}</p>
          {ad.description && <p className="mt-1 whitespace-pre-line break-words text-ink-700">{ad.description}</p>}
          <dl className="mt-2 grid gap-1 text-xs text-ink-500 sm:grid-cols-2">
            {ad.category && (
              <div>
                <dt className="inline">{t("category.one")}: </dt>
                <dd className="inline text-ink-900">{ad.category.name}</dd>
              </div>
            )}
            {ad.location && (
              <div>
                <dt className="inline">{t("ad.place")}: </dt>
                <dd className="inline text-ink-900">{[ad.location.name, ad.location.address].filter(Boolean).join(", ")}</dd>
              </div>
            )}
            {ad.moderation?.reason && (
              <div className="sm:col-span-2">
                <dt className="inline">{t("report.decision")}: </dt>
                <dd className="inline text-ink-900">{ad.moderation.reason}</dd>
              </div>
            )}
          </dl>
          <p className="mt-2 text-xs text-ink-500">{t("report.otherReports", d.advertisementReports)}</p>
        </div>
      )}
      <div>
        <h3 className="font-bold">{t("report.history")}</h3>
        <ol className="mt-1 space-y-1 text-xs text-ink-700">
          {d.history.map((h, i) => (
            <li key={`${h.at}-${i}`}>
              <span className="text-ink-500">{i18n.date(h.at)}</span> · <b>{t(`report.${h.status}`)}</b> · {h.by ? `@${h.by.username}` : "—"}
              {h.note ? ` · ${h.note}` : ""}
              {h.advertisementRemoved ? ` · ${t("report.adRemoved")}` : ""}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
