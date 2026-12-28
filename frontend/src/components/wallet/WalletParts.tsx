"use client";

import Link from "next/link";
import { useCallback } from "react";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { TX_STATUS_LABEL, TX_TYPE_LABEL } from "@/i18n/shared";
import { compactAmount, groupDigits, type InsufficientFunds, txSign, txTone } from "@/i18n/shared/wallet";
import { cn } from "@/lib/cn";
import { getWallet, type WalletTx } from "@/services/wallet.service";

/** «1 250 сум» на языке интерфейса. */
export function useMoney() {
  const { t } = useI18n();
  return useCallback((n: number) => t("wallet.uzs", { amount: groupDigits(n) }), [t]);
}

/** Кошелёк текущего пользователя. Загружается заново при каждом открытии страницы (после пополнения или списания). */
export function useWallet() {
  const { status, user } = useAuth();
  return useApiQuery(status === "authenticated" && user ? `wallet:${user._id}` : null, () => getWallet());
}

/** Единый адрес пополнения; from — куда вернуться, если в истории браузера нет предыдущей страницы. */
export const topUpHref = (from: string) => `/wallet/top-up?from=${encodeURIComponent(from)}`;

/** Овальный бейдж: иконка кошелька, краткая сумма и круглая зелёная «+». */
export function BalancePill({ balance, from, className }: { balance: number | undefined; from: string; className?: string }) {
  const { t } = useI18n();
  const money = useMoney();
  return (
    <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border border-brand-200 bg-surface pl-3 pr-1 shadow-card", className)}>
      <Link href="/wallet" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-900" aria-label={balance === undefined ? t("wallet.balance") : t("wallet.pillA11y", { amount: money(balance) })}>
        <Icon name="wallet" size={17} className="text-brand-700" />
        <span className="max-w-[5rem] truncate">{balance === undefined ? "…" : compactAmount(balance)}</span>
      </Link>
      <Link href={topUpHref(from)} aria-label={t("wallet.topUpA11y")} className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-white hover:bg-brand-hover">
        <Icon name="plus" size={16} strokeWidth={2.5} />
      </Link>
    </span>
  );
}

const TYPE_ICON: Record<WalletTx["type"], IconName> = { topup: "plus", charge: "megaphone", refund: "chevronLeft", adjustment: "wrench" };

/** Строка истории: тип, объявление или описание, дата, ID, статус и сумма со знаком. */
export function TxRow({ tx, showUser, children }: { tx: WalletTx; showUser?: boolean; children?: React.ReactNode }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = useMoney();
  const tone = txTone(tx);
  const user = showUser && typeof tx.user === "object" ? tx.user : null;
  return (
    <div className="flex items-start gap-3 p-4">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", tone === "failed" ? "bg-ink-100 text-ink-500" : tone === "refund" ? "bg-signal-100 text-signal-ink" : "bg-brand-50 text-brand-700")}>
        <Icon name={TYPE_ICON[tx.type]} size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{t(TX_TYPE_LABEL[tx.type])}</p>
        {(tx.advertisement?.title || tx.description) && <p className="truncate text-sm text-ink-500">{tx.advertisement?.title ?? tx.description}</p>}
        {user && <p className="truncate text-sm text-ink-500">@{user.username}</p>}
        <p className="truncate text-xs text-ink-500">
          {i18n.dateTime(tx.createdAt)} · <span className="select-all font-mono">{tx.code}</span>
        </p>
        <p className="mt-1 flex flex-wrap gap-1.5">
          <Badge tone={tx.status === "completed" ? "success" : "signal"}>{t(TX_STATUS_LABEL[tx.status])}</Badge>
          {tx.isTest && <Badge tone="signal">{t("tx.test")}</Badge>}
        </p>
        {children}
      </div>
      <span className={cn("shrink-0 text-right font-extrabold", tone === "credit" && "text-brand-700", tone === "refund" && "text-signal-ink", tone === "failed" && "text-ink-500 line-through")}>
        {txSign(tx)}
        {money(tx.amount)}
      </span>
    </div>
  );
}

/** Подробности операции. */
export function TxDetails({ tx }: { tx: WalletTx }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = useMoney();
  const admin = typeof tx.createdBy === "object" && tx.createdBy ? tx.createdBy : null;
  const rows: Array<[string, React.ReactNode]> = [
    [t("tx.id"), <span key="id" className="select-all font-mono">{tx.code}</span>],
    [t("tx.typeLabel"), t(TX_TYPE_LABEL[tx.type])],
    [t("tx.statusLabel"), t(TX_STATUS_LABEL[tx.status])],
    [t("tx.amount"), `${txSign(tx)}${money(tx.amount)}`],
    [t("tx.date"), i18n.dateTime(tx.createdAt)],
  ];
  if (tx.balanceAfter !== undefined) rows.push([t("tx.balanceAfter"), money(tx.balanceAfter)]);
  if (tx.advertisement) rows.push([t("tx.ad"), <Link key="ad" href={`/ads/${tx.advertisement._id}`} className="font-semibold text-brand-700">{tx.advertisement.title}</Link>]);
  if (tx.description) rows.push([t("tx.description"), tx.description]);
  if (admin) rows.push([t("tx.admin"), `@${admin.username}`]);
  return (
    <dl className="mt-2 grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-control bg-ink-50 p-3 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-500">{k}</dt>
          <dd className="break-words text-ink-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Нехватка средств: сколько не хватает и переход к пополнению. Данные публикации сохраняются. */
export function InsufficientFundsNotice({ info, from }: { info: InsufficientFunds; from: string }) {
  const { t } = useI18n();
  const money = useMoney();
  return (
    <div role="alert" className="rounded-card border border-signal-400 bg-signal-100/40 p-4">
      <p className="flex items-center gap-2 font-extrabold">
        <Icon name="wallet" size={20} className="text-signal-ink" /> {t("wallet.insufficientTitle")}
      </p>
      <p className="mt-1 text-sm">{t("wallet.insufficientText", { price: money(info.price), balance: money(info.balance), missing: money(info.missing) })}</p>
      <p className="mt-1 text-xs text-ink-500">{t("wallet.insufficientKeep")}</p>
      <ButtonLink href={topUpHref(from)} className="mt-3">
        <Icon name="plus" size={16} /> {t("wallet.topUpA11y")}
      </ButtonLink>
    </div>
  );
}
