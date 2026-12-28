"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { useMoney } from "@/components/wallet/WalletParts";
import { Segmented } from "@/components/wallet/WalletViews";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n/shared";
import { compactAmount } from "@/i18n/shared/wallet";
import { cn } from "@/lib/cn";
import { type FinanceDay, type FinancePeriod, getFinanceDaily, getFinanceSummary } from "@/services/wallet.service";

const PERIODS: FinancePeriod[] = ["today", "7d", "30d", "all"];
const PERIOD_LABEL: Record<FinancePeriod, MessageKey> = { today: "fin.period.today", "7d": "fin.period.7d", "30d": "fin.period.30d", all: "fin.period.all" };

/** Финансы: только реальные записи журнала. Пополнения — деньги пользователей, доход — списания минус возвраты. */
export function FinanceView() {
  const { t } = useI18n();
  const money = useMoney();
  const [period, setPeriod] = useState<FinancePeriod>("30d");
  const summary = useApiQuery(`admin:finance:${period}`, () => getFinanceSummary(period));
  const daily = useApiQuery(`admin:finance:daily:${period}`, () => getFinanceDaily(period));
  const s = summary.data;

  const tile = (label: MessageKey, value: number, note?: string, accent?: boolean) => (
    <div className="rounded-card border border-ink-200 bg-surface p-4 shadow-card">
      <p className="text-sm text-ink-500">{t(label)}</p>
      <p className={cn("mt-1 text-xl font-extrabold", accent && "text-brand-700")}>{money(value)}</p>
      {note && <p className="mt-1 text-xs text-ink-500">{note}</p>}
    </div>
  );

  return (
    <section aria-labelledby="finance-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="finance-title" className="text-lg font-extrabold">{t("admin.finance")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label={t("admin.finance")} value={period} options={PERIODS.map((p) => ({ value: p, label: t(PERIOD_LABEL[p]) }))} onChange={setPeriod} />
          <Button variant="outline" size="sm" onClick={() => { summary.reload(); daily.reload(); }} disabled={summary.loading}>
            {summary.loading ? t("common.refreshing") : t("common.refresh")}
          </Button>
        </div>
      </div>

      {summary.error != null && <ErrorState error={summary.error} onRetry={summary.reload} />}
      {!s && summary.loading && <div className="h-40 animate-pulse rounded-card bg-ink-100" aria-busy="true" />}
      {s && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tile("fin.revenue", s.periodTotals.revenue, t("fin.revenueNote"), true)}
            {tile("fin.topups", s.periodTotals.topups, t("fin.topupsNote"))}
            {tile("fin.spent", s.periodTotals.spent, `${t("fin.paid")}: ${s.periodTotals.paidPublications}`)}
            {tile("fin.refunds", s.periodTotals.refunds)}
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {tile("fin.outstanding", s.balances.outstanding, t("fin.outstandingNote", { count: s.balances.funded }))}
            <div className="space-y-1 rounded-card border border-ink-200 bg-surface p-4 text-sm text-ink-700 shadow-card">
              <p>{t("fin.counts", { all: s.counts.transactions, ok: s.counts.completed, bad: s.counts.failed })}</p>
              <p>{t("fin.adjustments", { plus: money(s.periodTotals.adjustmentsIn), minus: money(s.periodTotals.adjustmentsOut) })}</p>
              {s.periodTotals.testTopups > 0 && <p>{t("fin.testTopups", { amount: money(s.periodTotals.testTopups) })}</p>}
            </div>
          </div>
          <div className="overflow-x-auto rounded-card border border-ink-200 bg-surface shadow-card">
            <table className="w-full text-sm">
              <caption className="px-4 pt-4 text-left font-extrabold">{t("fin.byWindow")}</caption>
              <thead className="text-ink-500">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold" />
                  <th className="px-4 py-2 text-right font-semibold">{t("fin.legendTopups")}</th>
                  <th className="px-4 py-2 text-right font-semibold">{t("fin.legendRevenue")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-200">
                {(["today", "week", "month", "all"] as const).map((w, i) => (
                  <tr key={w}>
                    <th scope="row" className="px-4 py-2 text-left font-semibold">{t(PERIOD_LABEL[PERIODS[i]])}</th>
                    <td className="px-4 py-2 text-right tabular-nums">{money(s.topups[w])}</td>
                    <td className="px-4 py-2 text-right font-bold tabular-nums text-brand-700">{money(s.revenue[w])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="rounded-card border border-ink-200 bg-surface p-4 shadow-card">
        <h3 className="mb-3 font-extrabold">{t("fin.chart")}</h3>
        {daily.error != null && <ErrorState error={daily.error} onRetry={daily.reload} />}
        {daily.loading && <div className="h-40 animate-pulse rounded-control bg-ink-100" aria-busy="true" />}
        {daily.data && <DailyChart days={daily.data} />}
      </div>

      <Link href="/admin/transactions" className="inline-block text-sm font-semibold text-brand-700">
        {t("admin.transactions")} →
      </Link>
    </section>
  );
}

const HEIGHT = 160;

/**
 * Пополнения и доход по дням на одной шкале (обе величины в сумах). Цвета серий проверены на различимость
 * для светлой и тёмной темы; подпись дня — по наведению или фокусу; таблица — для чтения без графика.
 */
function DailyChart({ days }: { days: FinanceDay[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const money = useMoney();
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...days.map((d) => Math.max(d.topups, d.revenue)));
  const active = days.filter((d) => d.topups || d.revenue || d.refunds);
  const sel = days.find((d) => d.date === hover) ?? active.at(-1) ?? null;
  const label = (d: string) => i18n.date(`${d}T12:00:00Z`);
  const h = (v: number) => (v > 0 ? Math.max(2, Math.round((v / max) * HEIGHT)) : 0);

  return (
    <div className="[--fin-revenue:#0f7a42] [--fin-topups:#257de0] [[data-theme=dark]_&]:[--fin-revenue:#0aac23] [[data-theme=dark]_&]:[--fin-topups:#338ced]">
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-ink-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--fin-topups)]" />{t("fin.legendTopups")}</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--fin-revenue)]" />{t("fin.legendRevenue")}</span>
        <span className="ml-auto tabular-nums">{compactAmount(max)}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex items-end border-b border-ink-200 pt-2" style={{ height: HEIGHT + 8 }}>
          {days.map((d) => (
            <button
              key={d.date}
              type="button"
              aria-label={t("fin.dayValue", { date: label(d.date), topups: money(d.topups), revenue: money(d.revenue) })}
              onMouseEnter={() => setHover(d.date)}
              onFocus={() => setHover(d.date)}
              onClick={() => setHover(d.date)}
              className={cn("flex h-full shrink-0 items-end gap-0.5 rounded-sm px-1", sel?.date === d.date && "bg-ink-50")}
            >
              <span className="w-2 rounded-t-[3px] bg-[var(--fin-topups)]" style={{ height: h(d.topups) }} />
              <span className="w-2 rounded-t-[3px] bg-[var(--fin-revenue)]" style={{ height: h(d.revenue) }} />
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-sm text-ink-900" aria-live="polite">
        {sel ? t("fin.dayValue", { date: label(sel.date), topups: money(sel.topups), revenue: money(sel.revenue) }) : t("fin.noData")}
      </p>
      <p className="mt-1 text-xs text-ink-500">{t("fin.tz")}</p>
      {active.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-brand-700">{t("fin.byWindow")}</summary>
          <table className="mt-2 w-full">
            <thead className="text-ink-500">
              <tr>
                <th className="py-1 text-left font-semibold">{t("tx.date")}</th>
                <th className="py-1 text-right font-semibold">{t("fin.legendTopups")}</th>
                <th className="py-1 text-right font-semibold">{t("fin.spent")}</th>
                <th className="py-1 text-right font-semibold">{t("fin.refunds")}</th>
                <th className="py-1 text-right font-semibold">{t("fin.legendRevenue")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-200 tabular-nums">
              {active.map((d) => (
                <tr key={d.date}>
                  <td className="py-1">{label(d.date)}</td>
                  <td className="py-1 text-right">{money(d.topups)}</td>
                  <td className="py-1 text-right">{money(d.spent)}</td>
                  <td className="py-1 text-right">{money(d.refunds)}</td>
                  <td className="py-1 text-right font-bold">{money(d.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
