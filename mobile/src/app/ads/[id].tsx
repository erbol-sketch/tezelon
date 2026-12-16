import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getAdvertisement } from "@/api/services";
import { Button, Card, ErrorState, Loading, T } from "@/components/ui";
import { useFavorites } from "@/hooks/useFavorites";
import { useQuery } from "@/hooks/useQuery";
import { WEB_URL } from "@/lib/config";
import { AD_TYPE_LABEL, daysLeft, formatDate, pluralize, SURFACE_TYPE_LABEL } from "@/lib/format";
import { colors, radius } from "@/theme";

const STATUS_LABEL = { pending: "На модерации", active: "Активно", rejected: "Отклонено", deleted: "Удалено", expired: "Истекло" } as const;

export default function AdDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isFavorite, toggle } = useFavorites();
  const ad = useQuery(id ? `ad:${id}` : null, (signal) => getAdvertisement(id, signal));

  if (ad.loading) return <Loading />;
  if (ad.error || !ad.data) return ad.error ? <ErrorState error={ad.error} onRetry={ad.refetch} /> : <Loading />;

  const a = ad.data;
  const fav = isFavorite(a._id);
  const left = daysLeft(a.expiresAt);
  const coords = a.location?.coordinates?.coordinates;
  const author = typeof a.user === "object" ? a.user : null;

  const openRoute = () => {
    if (!coords) return;
    const [lng, lat] = coords;
    const url = Platform.OS === "ios" ? `maps://?daddr=${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`));
  };

  const rows: [string, string | undefined][] = [
    ["Категория", a.category?.name],
    ["Формат", AD_TYPE_LABEL[a.type]],
    ["Место", a.location ? [a.location.name, a.location.address].filter(Boolean).join(", ") : undefined],
    ["Поверхность", a.location ? SURFACE_TYPE_LABEL[a.location.surfaceType] : undefined],
    ["Размещено", a.activatedAt ? formatDate(a.activatedAt) : formatDate(a.createdAt)],
    ["Срок", left === null ? undefined : left === 0 ? "Истекает сегодня" : `Ещё ${pluralize(left, ["день", "дня", "дней"])}`],
    ["Автор", author?.name],
  ];

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 18 }}>
              <Pressable hitSlop={8} accessibilityLabel="Поделиться" onPress={() => Share.share({ message: `${a.title}\n${WEB_URL}/ads/${a._id}` })}>
                <Ionicons name="share-outline" size={23} color={colors.ink900} />
              </Pressable>
              <Pressable hitSlop={8} accessibilityLabel={fav ? "Убрать из избранного" : "В избранное"} onPress={() => toggle(a)}>
                <Ionicons name={fav ? "heart" : "heart-outline"} size={23} color={fav ? colors.danger600 : colors.ink900} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={[styles.media, { height: Math.min(width * 1.1, 560) }]}>
          {a.imageUrl ? (
            <Image source={{ uri: a.imageUrl }} style={StyleSheet.absoluteFill} contentFit="contain" transition={200} />
          ) : (
            <Ionicons name="image-outline" size={48} color={colors.ink300} />
          )}
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          {a.status !== "active" && (
            <View style={styles.status}>
              <T v="label" style={{ color: colors.warning600 }}>
                {STATUS_LABEL[a.status]}
                {a.moderation?.reason ? `: ${a.moderation.reason}` : ""}
              </T>
            </View>
          )}
          <T v="h1">{a.title}</T>
          {a.description ? <T style={{ color: colors.ink700 }}>{a.description}</T> : null}
          <Card style={{ gap: 12 }}>
            {rows
              .filter((r): r is [string, string] => !!r[1])
              .map(([k, v]) => (
                <View key={k} style={styles.row}>
                  <T v="caption" style={{ width: 110 }}>
                    {k}
                  </T>
                  <T style={{ flex: 1 }}>{v}</T>
                </View>
              ))}
          </Card>
          {coords && <Button title="Построить маршрут" icon="navigate-outline" variant="secondary" onPress={openRoute} />}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  media: { backgroundColor: colors.ink50, alignItems: "center", justifyContent: "center" },
  status: { alignSelf: "flex-start", backgroundColor: colors.warning50, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6 },
  row: { flexDirection: "row", gap: 12 },
});
