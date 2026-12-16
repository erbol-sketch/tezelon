import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { T } from "@/components/ui";
import { type FavoriteAd, useFavorites } from "@/hooks/useFavorites";
import { daysLeft, pluralize } from "@/lib/format";
import { colors, radius, shadow } from "@/theme";
import type { AdStatus } from "@/types/domain";

export type CardAd = FavoriteAd & { status?: AdStatus };

const STATUS: Partial<Record<AdStatus, { label: string; bg: string; fg: string }>> = {
  pending: { label: "На модерации", bg: colors.warning50, fg: colors.warning600 },
  rejected: { label: "Отклонено", bg: colors.danger50, fg: colors.danger600 },
  expired: { label: "Истекло", bg: colors.ink100, fg: colors.ink700 },
  deleted: { label: "Удалено", bg: colors.ink100, fg: colors.ink700 },
};

/** Карточка объявления в сетке: фото, название, место, срок. Формат и категория — на странице объявления. */
export const AdCard = memo(function AdCard({ ad }: { ad: CardAd }) {
  const { isFavorite, toggle } = useFavorites();
  const fav = isFavorite(ad._id);
  const left = daysLeft(ad.expiresAt);
  const st = ad.status ? STATUS[ad.status] : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={ad.title}
      onPress={() => router.push({ pathname: "/ads/[id]", params: { id: ad._id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.media}>
        {ad.imageUrl ? (
          <Image source={{ uri: ad.imageUrl }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} recyclingKey={ad._id} />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="image-outline" size={28} color={colors.ink300} />
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fav ? "Убрать из избранного" : "В избранное"}
          hitSlop={8}
          onPress={() => toggle(ad)}
          style={styles.heart}
        >
          <Ionicons name={fav ? "heart" : "heart-outline"} size={20} color={fav ? colors.danger600 : colors.ink700} />
        </Pressable>
      </View>
      <View style={styles.body}>
        {st ? (
          <View style={[styles.pill, { backgroundColor: st.bg }]}>
            <T v="label" style={{ color: st.fg, fontSize: 12 }}>
              {st.label}
            </T>
          </View>
        ) : null}
        <T v="title" numberOfLines={2} style={{ fontSize: 15 }}>
          {ad.title}
        </T>
        {ad.location?.name ? (
          <T v="caption" numberOfLines={1}>
            {ad.location.name}
          </T>
        ) : null}
        {left !== null && (!ad.status || ad.status === "active") ? (
          <T v="caption" style={{ color: colors.brand700 }}>
            {left === 0 ? "Истекает сегодня" : `Ещё ${pluralize(left, ["день", "дня", "дней"])}`}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden", ...shadow.card },
  media: { aspectRatio: 3 / 4, backgroundColor: colors.ink50 },
  placeholder: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  heart: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  body: { padding: 10, gap: 3 },
  pill: { alignSelf: "flex-start", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 2 },
});
