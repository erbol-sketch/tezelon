import { type Href, router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getOverview } from "@/api/admin";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { FormMessage } from "@/components/Form";
import { Card, type IconName, MenuRow, T } from "@/components/ui";
import { useRefetchOnReturn } from "@/hooks/usePagedQuery";
import { useQuery } from "@/hooks/useQuery";
import { errorMessage } from "@/lib/errors";
import { colors } from "@/theme";

const SECTIONS: { href: Href; icon: IconName; title: string; hint: string }[] = [
  { href: "/admin/moderation", icon: "shield-checkmark-outline", title: "Модерация", hint: "Одобрить или отклонить объявления" },
  { href: "/admin/reports", icon: "flag-outline", title: "Жалобы", hint: "Решения и снятие объявлений" },
  { href: "/admin/locations", icon: "location-outline", title: "Поверхности", hint: "Подтверждение новых мест" },
  { href: "/admin/users", icon: "people-outline", title: "Пользователи", hint: "Поиск и блокировка" },
  { href: "/admin/broadcast", icon: "megaphone-outline", title: "Рассылка", hint: "Уведомление всем пользователям" },
];

function Overview() {
  const insets = useSafeAreaInsets();
  const q = useQuery("admin:overview", getOverview);
  useRefetchOnReturn(q.refetch);

  const stats: { label: string; value?: number; href: Href; attention?: boolean }[] = [
    { label: "Объявления на модерации", value: q.data?.ads, href: "/admin/moderation", attention: true },
    { label: "Новые жалобы", value: q.data?.reports, href: "/admin/reports", attention: true },
    { label: "Поверхности на проверке", value: q.data?.locations, href: "/admin/locations", attention: true },
    { label: "Пользователей", value: q.data?.users, href: "/admin/users" },
  ];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={colors.brand600} colors={[colors.brand600]} />}
    >
      {q.error ? <FormMessage text={`Не удалось загрузить сводку. ${errorMessage(q.error, "admin")} Потяните вниз, чтобы обновить.`} /> : null}
      <View style={styles.grid}>
        {stats.map((s) => (
          <Pressable key={s.label} accessibilityRole="button" onPress={() => router.push(s.href)} style={styles.cell}>
            <Card style={{ flex: 1, gap: 4 }}>
              <T v="h1" style={s.attention && s.value ? { color: colors.brand600 } : undefined}>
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
            <MenuRow icon={s.icon} title={s.title} hint={s.hint} onPress={() => router.push(s.href)} />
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

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: { flexBasis: "45%", flexGrow: 1 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink100, marginLeft: 66 },
});
