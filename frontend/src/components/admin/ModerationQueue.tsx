"use client";

import Link from "next/link";
import { useState } from "react";
import { AdPoster } from "@/components/ads/AdPoster";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { errorMessage } from "@/lib/api/errors";
import { categoryLabel } from "@/lib/categoryStyle";
import { AD_TYPE_LABEL, formatDate, pluralize } from "@/lib/format";
import { approveAdvertisement, listPendingAdvertisements, rejectAdvertisement, type PendingAdvertisement } from "@/services/admin.service";

const PAGE_SIZE = 20;
const REASON_MIN = 3;
const REASON_MAX = 500;
const VERDICT: Record<string, string> = { SAFE: "без замечаний", REVIEW: "нужна проверка", REJECT: "рекомендовано отклонить" };

/** Очередь модерации: GET /admin/advertisements/pending, одобрение и отклонение с причиной. */
export function ModerationQueue() {
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<string | null>(null);
  const q = useApiQuery(`admin:pending:${page}`, () => listPendingAdvertisements(page, PAGE_SIZE));

  // При обновлении списка показываем прежний, пока не придёт новый (без мигания)
  const [shown, setShown] = useState<{ source?: typeof q.data; data?: typeof q.data }>({});
  if (q.data && q.data !== shown.source) setShown({ source: q.data, data: q.data });
  const data = shown.data;
  const total = data?.meta?.total ?? 0;
  const totalPages = data?.meta?.totalPages ?? 1;

  // Последний элемент страницы обработан — переходим на предыдущую
  if (data && data.items.length === 0 && page > 1 && !q.loading) setPage(page - 1);

  const done = (text: string) => {
    setFlash(text);
    q.reload();
  };

  return (
    <section aria-labelledby="moderation-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="moderation-title" className="text-lg font-extrabold">
          Ожидают проверки{data ? ` · ${total}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={q.reload} disabled={q.loading}>
          {q.loading ? "Обновляем…" : "Обновить"}
        </Button>
      </div>

      {flash && (
        <div className="mb-3">
          <Alert tone="success">
            <span className="flex items-start justify-between gap-3">
              {flash}
              <button type="button" onClick={() => setFlash(null)} aria-label="Скрыть" className="shrink-0">
                <Icon name="x" size={16} />
              </button>
            </span>
          </Alert>
        </div>
      )}

      {!data && q.loading && <div className="h-64 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {q.error != null && <ErrorState error={q.error} onRetry={q.reload} className="mb-3" />}
      {data && data.items.length === 0 && page === 1 && <EmptyState icon="check" title="Очередь пуста" text="Новых объявлений на модерации нет." />}

      {data && data.items.length > 0 && (
        <ul className="space-y-4" aria-busy={q.loading}>
          {data.items.map((ad) => (
            <li key={ad._id}>
              <ModerationCard ad={ad} onDone={done} />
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

function ModerationCard({ ad, onDone }: { ad: PendingAdvertisement; onDone: (message: string) => void }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const trimmed = reason.trim();
  const reasonOk = trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX;

  const run = async (kind: "approve" | "reject") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "approve") {
        await approveAdvertisement(ad._id);
        onDone(`Объявление «${ad.title}» одобрено и опубликовано.`);
      } else {
        await rejectAdvertisement(ad._id, trimmed);
        onDone(`Объявление «${ad.title}» отклонено.`);
      }
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  };

  const meta = ad.captureMetadata;
  const auto = ad.autoModeration;

  return (
    <article className="overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card" aria-labelledby={`ad-${ad._id}`}>
      <div className="grid gap-4 p-4 sm:grid-cols-[180px_1fr] sm:p-5">
        <AdPoster ad={ad} className="aspect-[4/3] w-full rounded-control sm:aspect-[3/4]" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="brand">{categoryLabel(ad.category) || "Без категории"}</Badge>
            <Badge>{AD_TYPE_LABEL[ad.type]}</Badge>
            <span className="text-ink-500">
              {formatDate(ad.createdAt)} · {pluralize(ad.durationDays, ["день", "дня", "дней"])}
            </span>
          </div>
          <h3 id={`ad-${ad._id}`} className="mt-2 break-words text-lg font-extrabold leading-snug">
            {ad.title}
          </h3>
          {ad.description ? (
            <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-line break-words text-sm text-ink-700">{ad.description}</p>
          ) : (
            <p className="mt-1 text-sm text-ink-400">Без описания</p>
          )}

          <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-ink-500">Автор</dt>
              <dd className="truncate">
                {ad.user ? (
                  <>
                    <b>{ad.user.name || ad.user.username}</b> @{ad.user.username}
                    {ad.user.email && <span className="block truncate text-xs text-ink-500">{ad.user.email}</span>}
                    <span className="block text-xs text-ink-500">
                      Репутация {ad.user.reputationScore ?? 0}
                      {ad.user.isBlocked && <span className="ml-1 font-bold text-danger-600">· заблокирован</span>}
                    </span>
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-ink-500">Место</dt>
              <dd className="truncate">
                {ad.location?.name ?? "—"}
                {ad.location?.address && <span className="block truncate text-xs text-ink-500">{ad.location.address}</span>}
              </dd>
            </div>
            {meta && (
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-ink-500">Снимок с места</dt>
                <dd className="text-xs text-ink-700">
                  {ad.captureImage?.url && (
                    <a href={ad.captureImage.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">
                      Открыть снимок
                    </a>
                  )}
                  <span className="block">
                    GPS ±{Math.round(meta.accuracy)} м{meta.distanceMeters !== undefined ? ` · ${Math.round(meta.distanceMeters)} м до точки` : ""}
                  </span>
                  <span className="block">{new Date(meta.capturedAt).toLocaleString("ru-RU")}</span>
                </dd>
              </div>
            )}
            {auto && (
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-ink-500">Автопроверка</dt>
                <dd className="text-xs text-ink-700">
                  <span className={auto.verdict === "SAFE" ? "font-semibold" : "font-bold text-danger-600"}>{VERDICT[auto.verdict] ?? auto.verdict}</span>
                  {!!auto.matchedTerms?.length && <span className="block break-words">Совпадения: {auto.matchedTerms.join(", ")}</span>}
                  {!!auto.reasons?.length && <span className="block break-words">Причины: {auto.reasons.join(", ")}</span>}
                </dd>
              </div>
            )}
          </dl>
          <Link href={`/ads/${ad._id}`} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            <Icon name="eye" size={16} /> Открыть страницу объявления
          </Link>
        </div>
      </div>

      <div className="space-y-3 border-t border-ink-200 bg-ink-50 p-4 sm:px-5">
        {error != null && <Alert>{errorMessage(error)}</Alert>}
        {mode === "reject" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (reasonOk) void run("reject");
            }}
            className="space-y-2"
          >
            <label htmlFor={`reason-${ad._id}`} className="block text-sm font-bold">
              Причина отклонения
            </label>
            <textarea
              id={`reason-${ad._id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={REASON_MAX}
              rows={3}
              autoFocus
              placeholder="Например: объявление нарушает правила площадки"
              aria-describedby={`reason-hint-${ad._id}`}
              className="w-full rounded-control border border-ink-200 bg-surface px-3 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none"
            />
            <p id={`reason-hint-${ad._id}`} className={trimmed.length > 0 && !reasonOk ? "text-xs text-danger-600" : "text-xs text-ink-500"}>
              От {REASON_MIN} до {REASON_MAX} символов · {trimmed.length}/{REASON_MAX}. Автор увидит причину в профиле.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="danger" size="sm" disabled={!reasonOk || busy !== null}>
                {busy === "reject" ? "Отклоняем…" : "Отклонить объявление"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setMode("idle")} disabled={busy !== null}>
                Отмена
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void run("approve")} disabled={busy !== null}>
              <Icon name="check" size={16} /> {busy === "approve" ? "Одобряем…" : "Одобрить"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMode("reject")} disabled={busy !== null}>
              <Icon name="x" size={16} /> Отклонить…
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
