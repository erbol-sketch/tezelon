"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { errorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { listUsers, setUserBlocked, type AdminUser } from "@/services/admin.service";

const PAGE_SIZE = 20;
const FILTERS: Array<{ value: "" | "true" | "false"; label: string }> = [
  { value: "", label: "Все" },
  { value: "false", label: "Активные" },
  { value: "true", label: "Заблокированные" },
];

/** Пользователи: GET /admin/users (q, isBlocked), блокировка — PATCH /admin/users/:id/block. */
export function UsersView() {
  const { user: me } = useAuth();
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [blocked, setBlocked] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const key = `${q}|${blocked}`;
  const list = useApiQuery(`admin:users:${key}:${page}`, () =>
    listUsers({ q: q || undefined, isBlocked: blocked === "" ? undefined : blocked === "true", page, limit: PAGE_SIZE }),
  );
  const [shown, setShown] = useState<{ source?: typeof list.data; data?: typeof list.data; key?: string }>({});
  if (list.data && list.data !== shown.source) setShown({ source: list.data, data: list.data, key });
  const data = shown.key === key ? shown.data : undefined;
  const totalPages = data?.meta?.totalPages ?? 1;

  return (
    <section aria-labelledby="users-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="users-title" className="text-lg font-extrabold">
          Пользователи{data ? ` · ${data.meta?.total ?? data.items.length}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={list.reload} disabled={list.loading}>
          {list.loading ? "Обновляем…" : "Обновить"}
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 basis-60 items-center gap-2 rounded-control border border-ink-200 bg-surface px-3 focus-within:border-brand-500">
          <Icon name="search" size={16} className="text-ink-400" />
          <span className="sr-only">Поиск пользователя</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            placeholder="Email, логин или имя"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none"
          />
        </label>
        <div className="flex gap-1 rounded-control bg-ink-100 p-1" role="group" aria-label="Статус пользователя">
          {FILTERS.map((f) => (
            <button
              key={f.value || "all"}
              type="button"
              aria-pressed={blocked === f.value}
              onClick={() => {
                setBlocked(f.value);
                setPage(1);
              }}
              className={cn("h-8 rounded-md px-3 text-xs font-bold transition-colors", blocked === f.value ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {flash && (
        <div className="mb-3">
          <Alert tone="success">{flash}</Alert>
        </div>
      )}
      {!data && list.loading && <div className="h-48 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {list.error != null && <ErrorState error={list.error} onRetry={list.reload} className="mb-3" />}
      {data && data.items.length === 0 && <EmptyState icon="user" title="Никого не нашли" text="Измените запрос или фильтр." />}
      {data && data.items.length > 0 && (
        <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card" aria-busy={list.loading}>
          {data.items.map((u) => (
            <li key={u._id}>
              <UserRow
                user={u}
                isMe={u._id === me?._id}
                onDone={(text) => {
                  setFlash(text);
                  list.reload();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm font-semibold">
          <Button variant="outline" size="sm" disabled={page <= 1 || list.loading} onClick={() => setPage(page - 1)}>
            ← Назад
          </Button>
          <span className="text-ink-500">
            {page} из {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages || list.loading} onClick={() => setPage(page + 1)}>
            Вперёд →
          </Button>
        </div>
      )}
    </section>
  );
}

function UserRow({ user: u, isMe, onDone }: { user: AdminUser; isMe: boolean; onDone: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [removeAds, setRemoveAds] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const blocking = !u.isBlocked;
  // backend запрещает блокировать себя и администраторов
  const canToggle = !isMe && !(u.role === "admin" && blocking);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await setUserBlocked(u._id, blocking ? { isBlocked: true, reason: reason.trim() || undefined, removeAdvertisements: removeAds || undefined } : { isBlocked: false });
      const name = `@${u.username}`;
      onDone(
        blocking
          ? `Пользователь ${name} заблокирован${r.rejectedAdvertisements ? `, отклонено объявлений: ${r.rejectedAdvertisements}` : ""}.`
          : `Пользователь ${name} разблокирован.`,
      );
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-extrabold text-brand-700">
          {(u.name || u.username).slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <b className="truncate">{u.name || u.username}</b>
            <span className="text-sm text-ink-500">@{u.username}</span>
            {u.role === "admin" && <Badge tone="brand">Админ</Badge>}
            {u.isBlocked ? <Badge tone="signal">Заблокирован</Badge> : <Badge tone="success">Активен</Badge>}
            {isMe && <Badge>Это вы</Badge>}
          </p>
          <p className="truncate text-xs text-ink-500">
            {u.email}
            {u.phone ? ` · ${u.phone}` : ""} · репутация {u.reputationScore} · с {formatDate(u.createdAt)}
          </p>
          {u.isBlocked && u.blockedReason && <p className="mt-0.5 text-xs text-danger-600">Причина: {u.blockedReason}</p>}
        </div>
        {canToggle && !confirming && (
          <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
            {blocking ? "Заблокировать…" : "Разблокировать…"}
          </Button>
        )}
      </div>

      {confirming && (
        <form
          className="mt-3 space-y-3 rounded-control border border-ink-200 bg-ink-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-sm font-bold">
            {blocking
              ? `Заблокировать @${u.username}? Пользователь не сможет входить и публиковать, все его сеансы завершатся.`
              : `Разблокировать @${u.username}? Пользователь снова сможет входить и публиковать.`}
          </p>
          {blocking && (
            <>
              <label className="block text-sm">
                <span className="font-semibold">Причина</span> <span className="text-ink-500">(необязательно, до 500 символов)</span>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  className="mt-1 h-10 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm text-ink-900 focus:border-brand-500 focus:outline-none"
                />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={removeAds} onChange={(e) => setRemoveAds(e.target.checked)} className="mt-0.5 accent-brand-600" />
                <span>Также отклонить все его активные и ожидающие объявления</span>
              </label>
            </>
          )}
          {error != null && <Alert>{errorMessage(error)}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" variant={blocking ? "danger" : "primary"} disabled={busy}>
              {busy ? "Сохраняем…" : blocking ? "Да, заблокировать" : "Да, разблокировать"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>
              Отмена
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
