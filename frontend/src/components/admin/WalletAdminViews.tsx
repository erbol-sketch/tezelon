"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useMoney } from "@/components/wallet/WalletParts";
import { Pager, Segmented, TxList } from "@/components/wallet/WalletViews";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { errorMessage, TX_STATUS_LABEL, TX_TYPE_LABEL } from "@/i18n/shared";
import { groupDigits, parseSignedAmount, TX_STATUSES, TX_TYPES, type TxStatus, type TxType } from "@/i18n/shared/wallet";
import { adjustBalance, getUserWallet, listAllTransactions, newIdempotencyKey, refundCharge, type WalletTx } from "@/services/wallet.service";

const FIELD = "h-10 w-full rounded-control border border-ink-200 bg-surface px-3 text-sm text-ink-900 focus:border-brand-500 focus:outline-none";
type AdminTx = WalletTx & { refundedBy?: string };

/** Все операции кошельков (или одного пользователя): поиск по ID, фильтры, подробности, возврат. */
export function TransactionsView({ userId, onChanged }: { userId?: string; onChanged?: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState<TxType | "">("");
  const [status, setStatus] = useState<TxStatus | "">("");
  const [page, setPage] = useState(1);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(/^[A-Za-z0-9-]*$/.test(text.trim()) ? text.trim() : "");
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const list = useApiQuery(`admin:tx:${userId ?? ""}:${type}:${status}:${q}:${page}`, () =>
    listAllTransactions(page, { userId, type: type || undefined, status: status || undefined, q: q || undefined }),
  );

  return (
    <section aria-labelledby="tx-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tx-title" className="text-lg font-extrabold">
          {t("admin.transactions")}
          {list.data?.meta ? ` · ${list.data.meta.total}` : ""}
        </h2>
        <Button variant="outline" size="sm" onClick={list.reload} disabled={list.loading}>
          {list.loading ? t("common.refreshing") : t("common.refresh")}
        </Button>
      </div>
      <label className="flex h-10 items-center gap-2 rounded-control border border-ink-200 bg-surface px-3 focus-within:border-brand-500">
        <Icon name="search" size={16} className="text-ink-400" />
        <span className="sr-only">{t("tx.search")}</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder={t("tx.searchPlaceholder")} className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Segmented label={t("tx.typeLabel")} value={type} options={[{ value: "" as const, label: t("common.all") }, ...TX_TYPES.map((v) => ({ value: v, label: t(TX_TYPE_LABEL[v]) }))]} onChange={(v) => { setType(v); setPage(1); }} />
        <Segmented label={t("tx.statusLabel")} value={status} options={[{ value: "" as const, label: t("common.all") }, ...TX_STATUSES.map((v) => ({ value: v, label: t(TX_STATUS_LABEL[v]) }))]} onChange={(v) => { setStatus(v); setPage(1); }} />
      </div>
      {flash && <Alert tone="success">{flash}</Alert>}
      {list.error != null && <ErrorState error={list.error} onRetry={list.reload} />}
      {!list.data && list.loading && <div className="h-40 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {list.data && list.data.items.length === 0 && <EmptyState icon="receipt" title={t("tx.empty")} />}
      {list.data && list.data.items.length > 0 && (
        <TxList
          items={list.data.items}
          showUser={!userId}
          actions={(tx) => (
            <TxActions
              tx={tx as AdminTx}
              showUser={!userId}
              onRefunded={() => {
                setFlash(t("refund.done"));
                list.reload();
                onChanged?.();
              }}
            />
          )}
        />
      )}
      <Pager page={page} totalPages={list.data?.meta?.totalPages ?? 1} onPage={setPage} busy={list.loading} />
    </section>
  );
}

function TxActions({ tx, showUser, onRefunded }: { tx: AdminTx; showUser: boolean; onRefunded: () => void }) {
  const { t } = useI18n();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const user = typeof tx.user === "object" ? tx.user : null;
  const canRefund = tx.type === "charge" && tx.status === "completed" && tx.advertisement?.status === "rejected" && !tx.refundedBy;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await refundCharge(tx._id, reason.trim());
      onRefunded();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {showUser && user && (
          <Link href={`/admin/users/${user._id}`} className="text-sm font-semibold text-brand-700">
            {t("tx.openUser")} @{user.username} →
          </Link>
        )}
        {tx.refundedBy && <Badge tone="signal">{`${t("refund.refunded")}: ${tx.refundedBy}`}</Badge>}
        {canRefund && !open && (
          <Button size="sm" onClick={() => setOpen(true)}>
            {t("refund.button", { amount: money(tx.amount) })}
          </Button>
        )}
      </div>
      {open && (
        <form
          className="space-y-3 rounded-control border border-ink-200 bg-surface p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-sm font-bold">{t("refund.title")}</p>
          <p className="text-sm text-ink-700">{t("refund.text")}</p>
          <label className="block text-sm">
            <span className="font-semibold">{t("refund.reason")}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={300} required className={`mt-1 ${FIELD}`} />
          </label>
          {error != null && <Alert>{errorMessage(error, t, "admin")}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || reason.trim().length < 5}>
              {busy ? t("common.saving") : t("refund.button", { amount: money(tx.amount) })}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Пользователь: кошелёк, ручная корректировка (причина + подтверждение) и вкладка «Транзакции». */
export function UserWalletView({ id }: { id: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = useMoney();
  const data = useApiQuery(`admin:user:wallet:${id}`, () => getUserWallet(id));
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<number | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  if (data.error != null) return <ErrorState error={data.error} onRetry={data.reload} />;
  if (!data.data) return <div className="h-40 animate-pulse rounded-card bg-ink-100" aria-busy="true" />;
  const { user, wallet } = data.data;

  const review = () => {
    const amount = parseSignedAmount(amountText);
    if (amount === null || amount === 0) return setLocal(t("adjust.badAmount"));
    if (reason.trim().length < 5) return setLocal(t("adjust.badReason"));
    setLocal(null);
    setFlash(null);
    setConfirming(amount);
  };

  const apply = async () => {
    if (confirming === null) return;
    setBusy(true);
    setError(null);
    try {
      await adjustBalance(id, { amount: confirming, reason: reason.trim(), idempotencyKey: key });
      setConfirming(null);
      setAmountText("");
      setReason("");
      setKey(newIdempotencyKey());
      setFlash(t("adjust.done"));
      data.reload();
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="text-sm font-semibold text-brand-700">
        ← {t("admin.users")}
      </Link>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-ink-200 bg-surface p-5 shadow-card">
          <p className="flex flex-wrap items-center gap-2">
            <b className="text-lg">{user.name || user.username}</b>
            <span className="text-sm text-ink-500">@{user.username}</span>
            {user.role === "admin" && <Badge tone="brand">{t("admin.short")}</Badge>}
            {user.isBlocked && <Badge tone="signal">{t("users.blocked")}</Badge>}
          </p>
          <p className="mt-1 text-sm text-ink-500">
            {user.email}
            {user.createdAt ? ` · ${t("users.since", { date: i18n.date(user.createdAt) })}` : ""}
          </p>
          <p className="mt-4 text-sm text-ink-500">{t("wallet.balance")}</p>
          <p className="select-all text-3xl font-extrabold">{money(wallet.balance)}</p>
        </section>
        <section className="space-y-3 rounded-card border border-ink-200 bg-surface p-5 shadow-card">
          <h2 className="font-extrabold">{t("adjust.title")}</h2>
          <label className="block text-sm">
            <span className="font-semibold">{t("adjust.amount")}</span>
            <input value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d\s+\-−]/g, ""))} maxLength={14} inputMode="numeric" className={`mt-1 ${FIELD}`} />
          </label>
          <label className="block text-sm">
            <span className="font-semibold">{t("adjust.reason")}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={`mt-1 ${FIELD}`} />
          </label>
          {local && <Alert>{local}</Alert>}
          {flash && <Alert tone="success">{flash}</Alert>}
          {confirming === null ? (
            <Button variant="outline" onClick={review}>{t("adjust.apply")}</Button>
          ) : (
            <div className="space-y-3 rounded-control border border-signal-400 bg-ink-50 p-3" role="alertdialog" aria-label={t("adjust.confirmTitle")}>
              <p className="text-sm font-bold">{t("adjust.confirmTitle")}</p>
              <p className="text-sm">{t("adjust.confirmText", { user: `@${user.username}`, amount: `${confirming > 0 ? "+" : ""}${groupDigits(confirming)}` })}</p>
              {error != null && <Alert>{errorMessage(error, t, "admin")}</Alert>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={confirming < 0 ? "danger" : "primary"} onClick={() => void apply()} disabled={busy}>
                  {busy ? t("common.saving") : t("adjust.apply")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)} disabled={busy}>
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
      <TransactionsView key={version} userId={id} onChanged={data.reload} />
    </div>
  );
}
