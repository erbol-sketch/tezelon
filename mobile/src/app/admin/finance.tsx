import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type FinancePeriod, getFinanceDaily, getFinanceSummary } from "@/api/wallet";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { FinanceChart } from "@/components/admin/FinanceChart";
import { Chips } from "@/components/admin/parts";
import { FormMessage } from "@/components/Form";
import { Card, ErrorState, Loading, MenuRow, T } from "@/components/ui";
import { useMoney } from "@/components/wallet";
import { useRefetchOnReturn } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { errorMessage, type MessageKey, useI18n } from "@/i18n";
import { fonts, themed, useTheme } from "@/theme";

const PERIODS: FinancePeriod[] = ["today", "7d", "30d", "all"];
const periodKey = (p: FinancePeriod) => `fin.period.${p}` as MessageKey;

function Finance() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const money = useMoney();
  const [period, setPeriod] = useState<FinancePeriod>("30d");
  const summary = useQuery(`admin:finance:${period}`, (signal) => getFinanceSummary(period, signal));
  const daily = useQuery(`admin:finance:daily:${period}`, (signal) => getFinanceDaily(period, signal));
  useRefetchOnReturn(summary.refetch);

  if (summary.error && !summary.data) return <ErrorState error={summary.error} onRetry={summary.refetch} />;
  const s = summary.data?.period === period ? summary.data : undefined;

  const tile = (label: MessageKey, value: number, note?: string, accent?: boolean) => (
    <Card style={styles.tile}>
      <T v="caption">{t(label)}</T>
      <T style={[styles.value, accent && { color: colors.brandFg }]}>{money(value)}</T>
      {note ? <T v="caption">{note}</T> : null}
    </Card>
  );

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}
      refreshControl={
        <RefreshControl
          refreshing={summary.refreshing}
          onRefresh={() => {
            summary.refetch();
            daily.refetch();
          }}
          tintColor={colors.brandFg}
          colors={[colors.brandFg]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      <Chips value={period} options={PERIODS.map((p) => ({ value: p, label: t(periodKey(p)) }))} onChange={setPeriod} />
      {summary.error ? <FormMessage text={errorMessage(summary.error, t, "admin")} /> : null}
      {!s ? (
        <Loading />
      ) : (
        <>
          <View style={styles.grid}>
            {tile("fin.revenue", s.periodTotals.revenue, t("fin.revenueNote"), true)}
            {tile("fin.topups", s.periodTotals.topups, t("fin.topupsNote"))}
            {tile("fin.spent", s.periodTotals.spent, `${t("fin.paid")}: ${s.periodTotals.paidPublications}`)}
            {tile("fin.refunds", s.periodTotals.refunds)}
          </View>
          {tile("fin.outstanding", s.balances.outstanding, t("fin.outstandingNote", { count: s.balances.funded }))}
          <Card style={{ gap: 6 }}>
            <T v="caption">{t("fin.counts", { all: s.counts.transactions, ok: s.counts.completed, bad: s.counts.failed })}</T>
            <T v="caption">{t("fin.adjustments", { plus: money(s.periodTotals.adjustmentsIn), minus: money(s.periodTotals.adjustmentsOut) })}</T>
            {s.periodTotals.testTopups ? <T v="caption">{t("fin.testTopups", { amount: money(s.periodTotals.testTopups) })}</T> : null}
          </Card>

          <Card style={{ gap: 8 }}>
            <T v="title">{t("fin.byWindow")}</T>
            {(["today", "week", "month", "all"] as const).map((w, i) => (
              <View key={w} style={styles.windowRow}>
                <T v="caption" style={{ flex: 1 }}>
                  {t(periodKey(PERIODS[i]))}
                </T>
                <T v="caption" style={{ color: colors.ink900 }}>
                  {money(s.topups[w])}
                </T>
                <T v="caption" style={{ color: colors.brandFg, minWidth: 100, textAlign: "right" }}>
                  {money(s.revenue[w])}
                </T>
              </View>
            ))}
            <T v="caption">
              {t("fin.legendTopups")} · {t("fin.legendRevenue")}
            </T>
          </Card>
        </>
      )}

      <Card style={{ gap: 8 }}>
        <T v="title">{t("fin.chart")}</T>
        {daily.error ? <FormMessage text={errorMessage(daily.error, t, "admin")} /> : daily.data ? <FinanceChart days={daily.data} /> : <Loading />}
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <MenuRow icon="receipt-outline" title={t("admin.transactions")} hint={t("admin.transactionsHint")} onPress={() => router.push("/admin/transactions")} />
      </Card>
    </ScrollView>
  );
}

export default function AdminFinanceScreen() {
  return (
    <AdminGuard>
      <Finance />
    </AdminGuard>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    tile: { flexBasis: "45%", flexGrow: 1, gap: 4 },
    value: { fontFamily: fonts.extrabold, fontSize: 18, lineHeight: 24, color: colors.ink900 },
    windowRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  }),
);
