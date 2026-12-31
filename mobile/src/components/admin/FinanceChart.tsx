import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { FinanceDay } from "@/api/wallet";
import { T } from "@/components/ui";
import { useMoney } from "@/components/wallet";
import { useI18n } from "@/i18n";
import { compactAmount } from "@/i18n/shared/wallet";
import { radius, themed, useTheme } from "@/theme";

/** Цвета серий проверены на различимость (в том числе при нарушениях цветового зрения) для обеих тем. */
const SERIES = {
  light: { topups: "#257de0", revenue: "#0f7a42" },
  dark: { topups: "#338ced", revenue: "#0aac23" },
};
const HEIGHT = 140;
const BAR = 7;
const GAP = 2;

/**
 * Пополнения и доход по дням — одна шкала (обе величины в сумах). Нажатие на день показывает точные значения;
 * под графиком — те же данные текстом (дни с операциями).
 */
export function FinanceChart({ days }: { days: FinanceDay[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { scheme, colors } = useTheme();
  const styles = useStyles();
  const money = useMoney();
  const series = SERIES[scheme];
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...days.map((d) => Math.max(d.topups, d.revenue)));
  const active = days.filter((d) => d.topups || d.revenue || d.refunds);
  const sel = days.find((d) => d.date === picked) ?? active.at(-1) ?? null;
  const dayLabel = (date: string) => i18n.date(`${date}T12:00:00Z`);
  const h = (v: number) => (v > 0 ? Math.max(2, Math.round((v / max) * HEIGHT)) : 0);

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.legend}>
        {(["topups", "revenue"] as const).map((k) => (
          <View key={k} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: series[k] }]} />
            <T v="caption">{t(k === "topups" ? "fin.legendTopups" : "fin.legendRevenue")}</T>
          </View>
        ))}
        <T v="caption" style={{ marginLeft: "auto" }}>
          {compactAmount(max)}
        </T>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "flex-end" }}>
        <View style={[styles.plot, { borderColor: colors.ink100 }]}>
          {days.map((d) => (
            <Pressable
              key={d.date}
              accessibilityRole="button"
              accessibilityLabel={t("fin.dayValue", { date: dayLabel(d.date), topups: money(d.topups), revenue: money(d.revenue) })}
              onPress={() => setPicked(d.date)}
              style={[styles.day, sel?.date === d.date && { backgroundColor: colors.ink50 }]}
            >
              <View style={[styles.bar, { height: h(d.topups), backgroundColor: series.topups }]} />
              <View style={[styles.bar, { height: h(d.revenue), backgroundColor: series.revenue }]} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {sel ? (
        <T v="caption" style={{ color: colors.ink900 }}>
          {t("fin.dayValue", { date: dayLabel(sel.date), topups: money(sel.topups), revenue: money(sel.revenue) })}
        </T>
      ) : (
        <T v="caption">{t("fin.noData")}</T>
      )}
      <T v="caption">{t("fin.tz")}</T>
    </View>
  );
}

const useStyles = themed(() =>
  StyleSheet.create({
    legend: { flexDirection: "row", alignItems: "center", gap: 14 },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
    swatch: { width: 10, height: 10, borderRadius: 3 },
    plot: { flexDirection: "row", alignItems: "flex-end", height: HEIGHT + 8, borderBottomWidth: 1, paddingTop: 8 },
    day: { flexDirection: "row", alignItems: "flex-end", gap: GAP, paddingHorizontal: 3, height: "100%", borderRadius: radius.sm },
    bar: { width: BAR, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  }),
);
