import { Stack } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/api/services";
import { Card, EmptyState, ErrorState, Loading, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { useI18n } from "@/i18n";
import { themed, useTheme } from "@/theme";
import type { AppNotification } from "@/types/domain";

export default function NotificationsScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const { colors } = useTheme();
  const styles = useStyles();
  const { status } = useAuth();
  const q = useQuery(status === "authenticated" ? "notifications" : null, () => listNotifications(1, 50));
  // Локальные отметки «прочитано», чтобы не перезагружать весь список
  const [readIds, setReadIds] = useState<Set<string> | "all">(new Set());

  if (status !== "authenticated") return <EmptyState icon="notifications-outline" title={t("auth.signInTitle")} text={t("notifications.signIn")} />;
  if (q.loading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;

  const isRead = (n: AppNotification) => readIds === "all" || readIds.has(n._id) || !!n.readAt;
  const items = q.data?.items ?? [];
  const hasUnread = items.some((n) => !isRead(n));

  const open = (n: AppNotification) => {
    if (isRead(n)) return;
    setReadIds((s) => (s === "all" ? s : new Set(s).add(n._id)));
    markNotificationRead(n._id).catch(() => undefined);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: hasUnread
            ? () => (
                <Pressable hitSlop={8} onPress={() => markAllNotificationsRead().then(() => setReadIds("all")).catch(() => undefined)}>
                  <T v="label" style={{ color: colors.brandFg }}>
                    {t("notifications.readAll")}
                  </T>
                </Pressable>
              )
            : undefined,
        }}
      />
      <FlatList
        data={items}
        keyExtractor={(n) => n._id}
        contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refetch} tintColor={colors.brandFg} colors={[colors.brandFg]} progressBackgroundColor={colors.surface} />}
        ListEmptyComponent={<EmptyState icon="notifications-off-outline" title={t("notifications.empty")} text={t("notifications.emptyText")} />}
        renderItem={({ item }) => {
          const unread = !isRead(item);
          return (
            <Pressable onPress={() => open(item)}>
              <Card style={[styles.item, unread && { borderColor: colors.brand100 }]}>
                {unread && <View style={styles.dot} />}
                <View style={{ flex: 1, gap: 4 }}>
                  <T v="title">{item.title}</T>
                  <T style={{ color: colors.ink700 }}>{item.message}</T>
                  <T v="caption">{i18n.dateTime(item.createdAt)}</T>
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    item: { flexDirection: "row", gap: 10, borderWidth: 1, borderColor: "transparent" },
    dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.brand600, marginTop: 6 },
  }),
);
