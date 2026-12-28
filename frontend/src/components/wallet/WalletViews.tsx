"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { MenuGroup, MenuRow } from "@/components/profile/ProfileMenu";
import { RequireAuth } from "@/components/profile/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, ErrorState } from "@/components/ui/States";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import { errorMessage, TOPUP_STATUS_LABEL, TX_STATUS_LABEL, TX_TYPE_LABEL } from "@/i18n/shared";
import { groupDigits, parseAmount, QUICK_AMOUNTS, TX_STATUSES, TX_TYPES, type TxStatus, type TxType } from "@/i18n/shared/wallet";
import { cn } from "@/lib/cn";
import { confirmTestTopUp, createTopUp, listMyTransactions, listProviders, type TopUpOrder, type WalletTx } from "@/services/wallet.service";
import { topUpHref, TxDetails, TxRow, useMoney, useWallet } from "./WalletParts";

const Skeleton = ({ h = "h-40" }: { h?: string }) => <div className={cn(h, "animate-pulse rounded-card bg-ink-100")} aria-busy="true" />;

// ───────────── «Мой кошелёк» ─────────────

export function WalletView() {
  return <RequireAuth next="/wallet">{() => <Wallet />}</RequireAuth>;
}

function Wallet() {
  const { t } = useI18n();
  const money = useMoney();
  const wallet = useWallet();
  const recent = useApiQuery("wallet:recent", () => listMyTransactions(1, {}, undefined, 5));
  if (wallet.error != null) return <ErrorState error={wallet.error} onRetry={wallet.reload} />;
  if (!wallet.data) return <Skeleton />;
  const w = wallet.data;
  return (
    <div className="space-y-4">
      <section className="rounded-card border border-ink-200 bg-surface p-5 shadow-card">
        <p className="text-sm text-ink-500">{t("wallet.balance")}</p>
        <p className="mt-1 select-all text-3xl font-extrabold tracking-tight">{money(w.balance)}</p>
        <p className="mt-2 text-sm text-ink-500">{w.chargeEnabled ? t("wallet.price", { amount: money(w.publicationPrice) }) : t("wallet.priceOff")}</p>
        <ButtonLink href={topUpHref("/wallet")} className="mt-4">
          <Icon name="plus" size={16} /> {t("wallet.topUp")}
        </ButtonLink>
      </section>
      <MenuGroup>
        <MenuRow icon="receipt" label={t("wallet.history")} hint={t("wallet.historyHint")} href="/wallet/history" />
      </MenuGroup>
      <section>
        <h2 className="mb-2 px-1 text-sm font-bold text-ink-500">{t("wallet.recent")}</h2>
        {recent.error != null && <ErrorState error={recent.error} onRetry={recent.reload} />}
        {recent.loading && <Skeleton h="h-24" />}
        {recent.data && recent.data.items.length === 0 && <EmptyState icon="receipt" title={t("tx.empty")} text={t("tx.emptyText")} />}
        {recent.data && recent.data.items.length > 0 && <TxList items={recent.data.items} />}
      </section>
    </div>
  );
}

/** Список операций; подробности — по нажатию. */
export function TxList({ items, showUser, actions }: { items: WalletTx[]; showUser?: boolean; actions?: (tx: WalletTx) => React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="divide-y divide-ink-200 overflow-hidden rounded-card border border-ink-200 bg-surface shadow-card">
      {items.map((tx) => (
        <li key={tx._id}>
          <button type="button" className="block w-full text-left hover:bg-ink-50" aria-expanded={open === tx._id} onClick={() => setOpen(open === tx._id ? null : tx._id)}>
            <TxRow tx={tx} showUser={showUser} />
          </button>
          {open === tx._id && (
            <div className="px-4 pb-4">
              <TxDetails tx={tx} />
              {actions?.(tx)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Фильтр-переключатель в стиле админ-панели. */
export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: Array<{ value: V; label: string }>; onChange: (v: V) => void; label: string }) {
  return (
    <div className="flex max-w-full gap-1 overflow-x-auto rounded-control bg-ink-100 p-1 [scrollbar-width:none]" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value || "all"}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("h-8 shrink-0 rounded-md px-3 text-xs font-bold transition-colors", value === o.value ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pager({ page, totalPages, onPage, busy }: { page: number; totalPages: number; onPage: (p: number) => void; busy?: boolean }) {
  const { t } = useI18n();
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm font-semibold">
      <Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>
        ← {t("common.back")}
      </Button>
      <span className="text-ink-500">{t("common.pageOf", { page, total: totalPages })}</span>
      <Button variant="outline" size="sm" disabled={page >= totalPages || busy} onClick={() => onPage(page + 1)}>
        {t("common.next")} →
      </Button>
    </div>
  );
}

// ───────────── История операций ─────────────

export function HistoryView() {
  return <RequireAuth next="/wallet/history">{() => <History />}</RequireAuth>;
}

function History() {
  const { t } = useI18n();
  const [type, setType] = useState<TxType | "">("");
  const [status, setStatus] = useState<TxStatus | "">("");
  const [page, setPage] = useState(1);
  const list = useApiQuery(`wallet:history:${type}:${status}:${page}`, () => listMyTransactions(page, { type: type || undefined, status: status || undefined }));
  return (
    <div className="space-y-3">
      <Segmented label={t("tx.typeLabel")} value={type} options={[{ value: "" as const, label: t("common.all") }, ...TX_TYPES.map((v) => ({ value: v, label: t(TX_TYPE_LABEL[v]) }))]} onChange={(v) => { setType(v); setPage(1); }} />
      <Segmented label={t("tx.statusLabel")} value={status} options={[{ value: "" as const, label: t("common.all") }, ...TX_STATUSES.map((v) => ({ value: v, label: t(TX_STATUS_LABEL[v]) }))]} onChange={(v) => { setStatus(v); setPage(1); }} />
      {list.error != null && <ErrorState error={list.error} onRetry={list.reload} />}
      {list.loading && <Skeleton />}
      {list.data && list.data.items.length === 0 && <EmptyState icon="receipt" title={t("tx.empty")} text={t("tx.emptyText")} />}
      {list.data && list.data.items.length > 0 && (
        <>
          {list.data.meta && <p className="px-1 text-xs text-ink-500">{t("common.total", { n: list.data.meta.total })}</p>}
          <TxList items={list.data.items} />
          <Pager page={page} totalPages={list.data.meta?.totalPages ?? 1} onPage={setPage} busy={list.loading} />
        </>
      )}
    </div>
  );
}

// ───────────── Пополнение ─────────────

/**
 * Одна страница пополнения. «Назад» — к странице, с которой пришли (история браузера; иначе — from).
 * Настоящие платёжные системы не подключены; тестовый способ доступен только вне production.
 */
export function TopUpView({ from }: { from: string }) {
  return <RequireAuth next={topUpHref(from)}>{() => <TopUp from={from} />}</RequireAuth>;
}

type WindowWithNavigation = Window & { navigation?: { canGoBack: boolean } };

function TopUp({ from }: { from: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const money = useMoney();
  const wallet = useWallet();
  const providers = useApiQuery("wallet:providers", () => listProviders());
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [testing, setTesting] = useState<TopUpOrder | null>(null);
  const [order, setOrder] = useState<TopUpOrder | null>(null);
  const running = useRef(false);

  if (wallet.error != null) return <ErrorState error={wallet.error} onRetry={wallet.reload} />;
  if (providers.error != null) return <ErrorState error={providers.error} onRetry={providers.reload} />;
  if (!wallet.data || !providers.data) return <Skeleton />;

  const { min, max } = wallet.data.topUpLimits;
  const available = providers.data.filter((p) => p.available);
  const provider = picked ?? available[0]?.id ?? null;
  const amount = parseAmount(text);

  const goBack = () => {
    const canGoBack = (window as WindowWithNavigation).navigation?.canGoBack ?? window.history.length > 1;
    if (canGoBack) router.back();
    else router.push(from);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (running.current) return;
    if (amount === null || amount < min || amount > max) return setLocalError(t("topup.badAmount", { min: groupDigits(min), max: groupDigits(max) }));
    if (!provider) return setLocalError(t("topup.chooseMethod"));
    running.current = true;
    setBusy(true);
    setError(null);
    setLocalError(null);
    try {
      const r = await createTopUp(amount, provider);
      if (r.payment.action === "test_confirm") setTesting(r.order);
      else setOrder(r.order);
    } catch (err) {
      setError(err);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const finishTest = async (outcome: "success" | "fail") => {
    if (!testing || running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      setOrder(await confirmTestTopUp(testing._id, outcome));
      setTesting(null);
      wallet.reload();
    } catch (err) {
      setError(err);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  if (order) {
    const paid = order.status === "paid";
    return (
      <div className="space-y-4">
        <section className="flex flex-col items-center rounded-card border border-ink-200 bg-surface p-6 text-center shadow-card" role="status">
          <span className={cn("grid h-14 w-14 place-items-center rounded-full", paid ? "bg-brand-50 text-brand-700" : "bg-signal-100 text-signal-ink")}>
            <Icon name={paid ? "check" : order.status === "pending" ? "clock" : "x"} size={28} />
          </span>
          <h2 className="mt-3 text-lg font-extrabold">{paid ? t("topup.success", { amount: money(order.amount) }) : t(TOPUP_STATUS_LABEL[order.status])}</h2>
          {order.status === "failed" && <p className="mt-1 text-sm text-ink-500">{t("topup.failedText")}</p>}
          <p className="mt-2 flex gap-1.5">
            <Badge tone={paid ? "success" : "signal"}>{t(TOPUP_STATUS_LABEL[order.status])}</Badge>
            {order.isTest && <Badge tone="signal">{t("tx.test")}</Badge>}
          </p>
          <p className="mt-2 select-all font-mono text-xs text-ink-500">{t("topup.order", { code: order.code })}</p>
          <p className="mt-1 text-sm text-ink-500">
            {t("topup.current")}: <b className="text-ink-900">{money(wallet.data.balance)}</b>
          </p>
        </section>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="lg" onClick={goBack}>{t("topup.back")}</Button>
          <Button size="lg" variant="outline" onClick={() => { setOrder(null); setText(""); }}>{t("topup.again")}</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <section className="rounded-card border border-ink-200 bg-surface p-5 shadow-card">
        <p className="text-sm text-ink-500">{t("topup.current")}</p>
        <p className="mt-1 text-2xl font-extrabold">{money(wallet.data.balance)}</p>
      </section>

      <section className="space-y-3 rounded-card border border-ink-200 bg-surface p-5 shadow-card">
        <label className="block text-sm font-semibold">
          {t("topup.amount")}
          <input
            value={text}
            inputMode="numeric"
            maxLength={12}
            placeholder={groupDigits(QUICK_AMOUNTS[1])}
            onChange={(e) => {
              setText(e.target.value.replace(/[^\d\s]/g, ""));
              setLocalError(null);
            }}
            className="mt-1 h-12 w-full rounded-control border border-ink-200 bg-surface px-3 text-lg font-bold focus:border-brand-500 focus:outline-none"
          />
        </label>
        <p className="text-xs text-ink-500">{t("topup.range", { min: money(min), max: money(max) })}</p>
        <p className="text-sm font-semibold">{t("topup.quick")}</p>
        <div className="flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={amount === a}
              onClick={() => setText(String(a))}
              className={cn("h-9 rounded-full border px-3 text-sm font-semibold", amount === a ? "border-brand-600 bg-brand-600 text-white" : "border-ink-200 bg-surface hover:bg-ink-50")}
            >
              {groupDigits(a)}
            </button>
          ))}
        </div>
      </section>

      <fieldset className="space-y-2 rounded-card border border-ink-200 bg-surface p-5 shadow-card">
        <legend className="px-1 text-sm font-semibold">{t("topup.methods")}</legend>
        {providers.data.map((p) => (
          <label
            key={p.id}
            className={cn(
              "flex h-14 items-center gap-3 rounded-control border px-3",
              p.id === provider ? "border-brand-600 bg-brand-50" : "border-ink-200",
              p.available ? "cursor-pointer" : "cursor-not-allowed opacity-60",
            )}
          >
            <input type="radio" name="provider" value={p.id} checked={p.id === provider} disabled={!p.available} onChange={() => setPicked(p.id)} className="accent-brand-600" />
            <span className="flex-1 font-bold">{p.isTest ? t("topup.testMethod") : p.title}</span>
            {p.isTest ? <Badge tone="signal">{t("tx.test")}</Badge> : !p.available && <Badge>{t("topup.soon")}</Badge>}
          </label>
        ))}
        {available.length === 0 && <Alert tone="info">{t("topup.noMethods")}</Alert>}
        {available.some((p) => p.isTest) && <p className="text-xs text-ink-500">{t("topup.testNote")}</p>}
      </fieldset>

      {localError && <Alert>{localError}</Alert>}
      {error != null && <Alert>{errorMessage(error, t)}</Alert>}

      {testing ? (
        <section className="space-y-3 rounded-card border border-signal-400 bg-surface p-5 shadow-card" aria-live="polite">
          <h2 className="font-extrabold">{t("topup.testTitle")}</h2>
          <p className="text-sm">{t("topup.testText", { amount: money(testing.amount) })}</p>
          <p className="text-xs text-ink-500">{t("topup.testNote")}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void finishTest("success")} disabled={busy}>{t("topup.testPay")}</Button>
            <Button variant="outline" onClick={() => void finishTest("fail")} disabled={busy}>{t("topup.testDecline")}</Button>
          </div>
        </section>
      ) : (
        <Button type="submit" size="lg" className="w-full" disabled={busy || available.length === 0}>
          {t("topup.continue")}
        </Button>
      )}
    </form>
  );
}
