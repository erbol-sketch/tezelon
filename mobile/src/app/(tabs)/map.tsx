import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMapLocations } from "@/api/services";
import { CategorySelect } from "@/components/CategorySelect";
import { type MapBounds, MapCanvas, type MapCanvasRef, type MapTarget } from "@/components/map/MapCanvas";
import { T } from "@/components/ui";
import { placeName, useI18n } from "@/i18n";
import { fonts, radius, shadow, themed, useTheme } from "@/theme";
import type { MapLocation } from "@/types/domain";

/** Ташкент — стартовая область, пока нет координат пользователя. */
const INITIAL: MapTarget = { latitude: 41.3111, longitude: 69.2797, delta: 0.08 };
const INITIAL_BOUNDS: MapBounds = [
  INITIAL.longitude - INITIAL.delta / 2,
  INITIAL.latitude - INITIAL.delta / 2,
  INITIAL.longitude + INITIAL.delta / 2,
  INITIAL.latitude + INITIAL.delta / 2,
];

const clamp = (n: number, lim: number) => Math.max(-lim, Math.min(lim, n));
const bboxOf = ([west, south, east, north]: MapBounds) =>
  [clamp(west, 180), clamp(south, 90), clamp(east, 180), clamp(north, 90)].map((n) => n.toFixed(5)).join(",");

export default function MapScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapCanvasRef>(null);
  const [bounds, setBounds] = useState<MapBounds>(INITIAL_BOUNDS);
  const [categoryId, setCategoryId] = useState("");
  const [items, setItems] = useState<MapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<MapLocation | null>(null);
  const [hasLocation, setHasLocation] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(0);

  // Загружаем только видимую область, с задержкой после остановки карты
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      getMapLocations({ bbox: bboxOf(bounds), categoryId: categoryId || undefined }, controller.signal)
        .then((r) => {
          if (controller.signal.aborted) return;
          setItems(r);
          setFailed(false);
        })
        .catch(() => !controller.signal.aborted && setFailed(true))
        .finally(() => !controller.signal.aborted && setLoading(false));
    }, 350);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [bounds, categoryId]);

  // Точки прежней категории убираем сразу, новые приходят по тому же bbox
  const changeCategory = (id: string) => {
    setCategoryId(id);
    setItems([]);
    setSelected(null);
    setFailed(false);
    setLoading(true);
  };

  // Если доступ к геолокации уже дан — центрируем на пользователе (без запроса разрешения при открытии карты)
  useEffect(() => {
    Location.getForegroundPermissionsAsync()
      .then(async (p) => {
        if (!p.granted) return;
        setHasLocation(true);
        const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        mapRef.current?.centerOn({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, delta: 0.02 });
      })
      .catch(() => undefined);
  }, []);

  const locateMe = useCallback(async () => {
    const p = await Location.requestForegroundPermissionsAsync();
    if (!p.granted) return;
    setHasLocation(true);
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    mapRef.current?.centerOn({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, delta: 0.01 });
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <MapCanvas
        ref={mapRef}
        initial={INITIAL}
        items={items}
        showsUserLocation={hasLocation}
        topInset={insets.top + 8 + 44}
        bottomInset={selected ? sheetHeight + 12 : 0}
        onBoundsChange={setBounds}
        onSelect={setSelected}
        onPressEmpty={() => setSelected(null)}
      />

      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 8 }]}>
        <View pointerEvents="box-none" style={styles.filters}>
          <CategorySelect value={categoryId} onChange={changeCategory} style={styles.pill} />
          <View style={styles.pill}>
            {loading ? <ActivityIndicator size="small" color={colors.brandFg} /> : <Ionicons name="location" size={16} color={colors.brandFg} />}
            <T v="label">{failed ? t("map.loadFailedShort") : items.length ? t("common.places", { n: items.length }) : loading ? t("common.loading") : t("map.emptyHere")}</T>
          </View>
        </View>
        <Pressable accessibilityLabel={t("map.myLocation")} onPress={locateMe} style={styles.round}>
          <Ionicons name="locate" size={22} color={colors.ink900} />
        </Pressable>
      </View>

      {selected && (
        <View onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)} style={[styles.sheet, { paddingBottom: 12 }]}>
          <T v="title" numberOfLines={1}>
            {placeName(t, selected.name)}
          </T>
          <T v="caption" numberOfLines={1}>
            {t(categoryId ? "map.adsInCategory" : "map.adsOfMax", { ads: t("common.ads", { n: selected.activeAdvertisementsCount }), max: selected.maxAdvertisements })}
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 10 }}>
            {selected.previews.map((p) => (
              <Pressable key={p._id} onPress={() => router.push({ pathname: "/ads/[id]", params: { id: p._id } })} style={styles.preview}>
                <View style={styles.previewImg}>{p.imageUrl ? <Image source={{ uri: p.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
                <T v="caption" numberOfLines={2} style={{ color: colors.ink900, fontFamily: fonts.semibold }}>
                  {p.title}
                </T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    top: { position: "absolute", left: 12, right: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
    filters: { flexShrink: 1, alignItems: "flex-start", gap: 8 },
    pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: 14, height: 40, ...shadow.card },
    round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
    sheet: { position: "absolute", left: 12, right: 12, bottom: 12, backgroundColor: colors.surface, borderRadius: radius.xl, padding: 16, ...shadow.card },
    preview: { width: 110, gap: 6 },
    previewImg: { width: 110, height: 110, borderRadius: radius.md, backgroundColor: colors.ink50, overflow: "hidden" },
  }),
);
