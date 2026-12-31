import { type Href, router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getOverview } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { FormMessage } from "@/components/Form";
import { Card, type IconName, MenuRow, T } from "@/components/ui";
import { useRefetchOnReturn } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { errorMessage, type MessageKey, useI18n } from "@/i18n";
import { themed, useTheme } from "@/theme";

const SECTIONS: { href: Href; icon: IconName; title: MessageKey; hint: MessageKey }[] = [
  { href: "/admin/moderation", icon: "shield-checkmark-outline", title: "admin.moderation", hint: "admin.moderationHint" },
  { href: "/admin/reports", icon: "flag-outline", title: "admin.reports", hint: "admin.reportsHint" },
  { href: "/admin/locations", icon: "location-outline", title: "admin.locations", hint: "admin.locationsHint" },
  { href: "/admin/users", icon: "people-outline", title: "admin.users", hint: "admin.usersHint" },
  { href: "/admin/broadcast", icon: "megaphone-outline", title: "admin.broadcast", hint: "admin.broadcastHint" },
  { href: "/admin/finance", icon: "stats-chart-outline", title: "admin.finance", hint: "admin.financeHint" },
  { href: "/admin/transactions", icon: "receipt-outline", title: "admin.transactions", hint: "admin.transactionsHint" },
];

function Overview() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const q = useQuery("admin:overview", getOverview);
  useRefetchOnReturn(q.refetch);

  const stats: { label: string; value?: number; href: Href; attention?: boolean }[] = [
    { label: t("admin.statAds"), value: q.data?.ads, href: "/admin/moderation", attention: true },
    { label: t("admin.statReports"), value: q.data?.reports, href: "/admin/reports", attention: true },
    { label: t("admin.statLocations"), value: q.data?.locations, href: "/admin/locations", attention: true },
    { label: t("admin.statUsers"), value: q.data?.users, href: "/admin/users" },
  ];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={colors.brandFg} colors={[colors.brandFg]} progressBackgroundColor={colors.surface} />}
    >
      {q.error ? <FormMessage text={t("admin.overviewFailed", { error: errorMessage(q.error, t, "admin") })} /> : null}
      <View style={styles.grid}>
        {stats.map((s) => (
          <Pressable key={s.label} accessibilityRole="button" onPress={() => router.push(s.href)} style={styles.cell}>
            <Card style={{ flex: 1, gap: 4 }}>
              <T v="h1" style={s.attention && s.value ? { color: colors.brandFg } : undefined}>
                {s.value ?? (q.loading ? "…" : "—")}
              </T>
              <T v="caption">{s.label}</T>
            </Card>
          </Pressable>
        ))}
      </View>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {SECTIONS.map((s, i) => (
          <View key={s.title}>
            {i > 0 && <View style={styles.sep} />}
            <MenuRow icon={s.icon} title={t(s.title)} hint={t(s.hint)} onPress={() => router.push(s.href)} />
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

export default function AdminOverviewScreen() {
  return (
    <AdminGuard>
      <Overview />
    </AdminGuard>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    cell: { flexBasis: "45%", flexGrow: 1 },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink100, marginLeft: 66 },
  }),
);
