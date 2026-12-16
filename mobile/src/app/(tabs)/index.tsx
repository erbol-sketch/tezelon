import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listAdvertisements } from "@/api/services";
import { AdGrid } from "@/components/AdGrid";
import { CategorySelect } from "@/components/CategorySelect";
import { Logo } from "@/components/Logo";
import { EmptyState, ErrorState, Loading, T } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@/hooks/useQuery";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { colors, fonts, radius, shadow } from "@/theme";
import type { Advertisement } from "@/types/domain";

const PAGE_SIZE = 20;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, status } = useAuth();
  const unread = useUnreadCount();

  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");

  // Пагинация: первая страница через useQuery, следующие дозагружаются
  const key = `ads:${query}:${categoryId}`;
  const first = useQuery(key, async (signal) => ({ ...(await listAdvertisements({ q: query || undefined, categoryId: categoryId || undefined, limit: PAGE_SIZE }, signal)), categoryId }));
  // useQuery держит прежний ответ до прихода нового — объявления другой категории не показываем
  const page = first.data?.categoryId === categoryId ? first.data : undefined;
  const [more, setMore] = useState<{ key: string; items: Advertisement[]; page: number; done: boolean }>({ key, items: [], page: 1, done: false });
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = useMemo(() => (more.key === key ? more : { key, items: [] as Advertisement[], page: 1, done: false }), [more, key]);
  const totalPages = page?.meta?.totalPages ?? 1;

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 400);
    return () => clearTimeout(t);
  }, [q]);

  const loadMore = useCallback(() => {
    if (loadingMore || extra.done || extra.page >= totalPages || !page) return;
    setLoadingMore(true);
    listAdvertisements({ q: query || undefined, categoryId: categoryId || undefined, limit: PAGE_SIZE, page: extra.page + 1 })
      .then((r) => setMore({ key, items: [...extra.items, ...r.items], page: extra.page + 1, done: r.items.length === 0 }))
      .catch(() => setMore({ ...extra, done: true }))
      .finally(() => setLoadingMore(false));
  }, [loadingMore, extra, totalPages, page, query, categoryId, key]);

  const refresh = () => {
    setMore({ key, items: [], page: 1, done: false });
    first.refetch();
  };

  const items = [...(page?.items ?? []), ...extra.items];
  const firstName = user?.name?.split(" ")[0];

  const header = (
    <View style={{ paddingHorizontal: 6, paddingTop: insets.top + 8, gap: 14, paddingBottom: 8 }}>
      <View style={styles.topRow}>
        <Logo />
        {status === "authenticated" && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread ? `Уведомления, непрочитанных: ${unread}` : "Уведомления"}
            onPress={() => router.push("/notifications")}
            style={styles.bell}
          >
            <Ionicons name="notifications-outline" size={24} color={colors.ink900} />
            {unread > 0 && (
              <View style={styles.badge}>
                <T style={styles.badgeText}>{unread > 99 ? "99+" : unread}</T>
              </View>
            )}
          </Pressable>
        )}
      </View>

      <View>
        <T v="h1" numberOfLines={1}>
          {status === "authenticated" && firstName ? `Привет, ${firstName}!` : "Добро пожаловать!"}
        </T>
        <T v="caption">Объявления на стенах вашего города</T>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.ink500} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={width < 400 ? "Поиск" : "Поиск объявлений"}
          placeholderTextColor={colors.ink500}
          returnKeyType="search"
          style={styles.searchInput}
          clearButtonMode="while-editing"
        />
        <CategorySelect value={categoryId} onChange={setCategoryId} style={styles.category} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <AdGrid
        items={items}
        columns={width >= 700 ? 3 : 2}
        header={header}
        refreshing={first.refreshing}
        onRefresh={refresh}
        onEndReached={loadMore}
        footer={loadingMore ? <ActivityIndicator style={{ margin: 16 }} color={colors.brand600} /> : null}
        empty={first.error ? <ErrorState error={first.error} onRetry={refresh} /> : !page ? <Loading /> : <EmptyState icon="search" title="Ничего не найдено" text={query || categoryId ? "Попробуйте изменить запрос или категорию." : "Пока нет активных объявлений."} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  bell: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.danger600,
    borderWidth: 2,
    borderColor: colors.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontFamily: fonts.bold, fontSize: 10, lineHeight: 12 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 50,
    ...shadow.card,
  },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 16, color: colors.ink900, height: "100%" },
  category: { maxWidth: "50%", height: "100%", paddingLeft: 12, borderLeftWidth: 1, borderLeftColor: colors.ink100 },
});
