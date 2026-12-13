"use client";

import Link from "next/link";
import { useState } from "react";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { errorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { listReports, reviewReport, type Report, type ReportReason, type ReportStatus, type ReviewReportInput } from "@/services/admin.service";

const PAGE_SIZE = 20;
const NOTE_MAX = 500;

const STATUS_LABEL: Record<ReportStatus, string> = { pending: "Новые", reviewed: "Рассмотрены", resolved: "Решены", rejected: "Отклонены" };
const STATUS_TONE: Record<ReportStatus, "signal" | "neutral" | "success"> = { pending: "signal", reviewed: "neutral", resolved: "success", rejected: "neutral" };
const REASON_LABEL: Record<ReportReason, string> = {
  spam: "Спам",
  fraud: "Мошенничество",
  offensive: "Оскорбительное содержание",
  illegal: "Незаконное содержание",
  misleading: "Вводит в заблуждение",
  wrong_location: "Неверное место",
  other: "Другое",
};
const DECISIONS: Array<{ value: ReviewReportInput["status"]; label: string }> = [
  { value: "resolved", label: "Решена" },
  { value: "reviewed", label: "Рассмотрена" },
  { value: "rejected", label: "Отклонена (жалоба необоснованна)" },
];
const FILTERS: Array<ReportStatus | ""> = ["pending", "reviewed", "resolved", "rejected", ""];

/** Жалобы: GET /admin/reports (фильтр по статусу) и рассмотрение PATCH /admin/reports/:id. */
export function ReportsView() {
  const [status, setStatus] = useState<ReportStatus | "">("pending");
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<string | null>(null);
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
          Жалобы{data ? ` · ${data.meta?.total ?? data.items.length}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={q.reload} disabled={q.loading}>
          {q.loading ? "Обновляем…" : "Обновить"}
        </Button>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-control bg-ink-100 p-1 [scrollbar-width:none]" role="group" aria-label="Статус жалоб">
        {FILTERS.map((s) => (
          <button
            key={s || "all"}
            type="button"
            aria-pressed={status === s}
            onClick={() => pickStatus(s)}
            className={cn("h-8 shrink-0 rounded-md px-3 text-xs font-bold transition-colors", status === s ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
          >
            {s ? STATUS_LABEL[s] : "Все"}
          </button>
        ))}
      </div>

      {flash && (
        <div className="mb-3">
          <Alert tone="success">{flash}</Alert>
        </div>
      )}
      {!data && q.loading && <div className="h-48 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {q.error != null && <ErrorState error={q.error} onRetry={q.reload} className="mb-3" />}
      {data && data.items.length === 0 && page === 1 && (
        <EmptyState icon="flag" title="Жалоб нет" text={status ? `В разделе «${STATUS_LABEL[status]}» пусто.` : "Пользователи пока не отправляли жалоб."} />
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
              />
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm font-semibold">
          <Button variant="outline" size="sm" disabled={page <= 1 || q.loading} onClick={() => setPage(page - 1)}>
            ← Назад
          </Button>
          <span className="text-ink-500">
            {page} из {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages || q.loading} onClick={() => setPage(page + 1)}>
            Вперёд →
          </Button>
        </div>
      )}
    </section>
  );
}

function ReportCard({ report: r, onDone }: { report: Report; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<ReviewReportInput["status"]>("resolved");
  const [note, setNote] = useState("");
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ad = r.advertisement;
  const canRemove = !!ad && (ad.status === "pending" || ad.status === "active");

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await reviewReport(r._id, { status: decision, resolutionNote: note.trim() || undefined, removeAdvertisement: canRemove && remove ? true : undefined });
      onDone(res.advertisement ? "Жалоба обработана, объявление отклонено." : "Жалоба обработана.");
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <article className="rounded-card border border-ink-200 bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
        <Badge tone="brand">{REASON_LABEL[r.reason] ?? r.reason}</Badge>
        <span className="text-ink-500">
          {formatDate(r.createdAt)} · от {r.reportedBy ? `@${r.reportedBy.username}` : "—"}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {ad ? (
          <>
            <Link href={`/ads/${ad._id}`} className="min-w-0 break-words font-extrabold text-ink-900 hover:text-brand-700 hover:underline">
              {ad.title}
            </Link>
            <StatusBadge status={ad.status} />
            {!!ad.reportsCount && <span className="text-xs text-ink-500">жалоб на объявление: {ad.reportsCount}</span>}
          </>
        ) : (
          <span className="text-sm text-ink-500">Объявление удалено</span>
        )}
      </div>
      {r.description && <p className="mt-2 whitespace-pre-line break-words text-sm text-ink-700">{r.description}</p>}
      {r.status !== "pending" && (r.resolutionNote || r.reviewedAt) && (
        <p className="mt-2 text-xs text-ink-500">
          Решение{r.reviewedAt ? ` от ${formatDate(r.reviewedAt)}` : ""}
          {r.resolutionNote ? `: ${r.resolutionNote}` : ""}
        </p>
      )}

      {!open ? (
        <Button variant={r.status === "pending" ? "primary" : "outline"} size="sm" className="mt-3" onClick={() => setOpen(true)}>
          {r.status === "pending" ? "Рассмотреть" : "Изменить решение"}
        </Button>
      ) : (
        <form
          className="mt-3 space-y-3 rounded-control border border-ink-200 bg-ink-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset>
            <legend className="text-sm font-bold">Решение</legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {DECISIONS.map((d) => (
                <label key={d.value} className="inline-flex items-center gap-2 text-sm">
                  <input type="radio" name={`decision-${r._id}`} value={d.value} checked={decision === d.value} onChange={() => setDecision(d.value)} className="accent-brand-600" />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`note-${r._id}`} className="text-sm font-bold">
              Комментарий <span className="font-normal text-ink-500">(необязательно, до {NOTE_MAX} символов)</span>
            </label>
            <textarea
              id={`note-${r._id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={NOTE_MAX}
              rows={2}
              className="mt-1 w-full rounded-control border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 focus:border-brand-500 focus:outline-none"
            />
          </div>
          {canRemove && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} className="mt-0.5 accent-brand-600" />
              <span>
                <b>Отклонить объявление</b> — снять его с публикации. Причиной станет комментарий (или причина жалобы).
              </span>
            </label>
          )}
          {error != null && <Alert>{errorMessage(error)}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant={remove && canRemove ? "danger" : "primary"} disabled={busy}>
              <Icon name="check" size={16} /> {busy ? "Сохраняем…" : remove && canRemove ? "Сохранить и отклонить объявление" : "Сохранить решение"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>
              Отмена
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}
