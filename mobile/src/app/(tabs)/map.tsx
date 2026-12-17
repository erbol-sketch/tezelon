import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CategorySelect } from "@/components/CategorySelect";
import { type MapBounds, MapCanvas, type MapCanvasRef, type MapTarget } from "@/components/map/MapCanvas";
import { T } from "@/components/ui";
import { deltaFor, type GpsFix } from "@/features/location/fix";
import { type LocateStatus, useLocateMe } from "@/hooks/useLocateMe";
import { useMapMarkers } from "@/hooks/useMapMarkers";
import { type MessageKey, placeName, useI18n } from "@/i18n";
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

/** Центр или масштаб отличается от того, на что карту навело приложение, — значит, её двигал пользователь. */
const movedFrom = (target: MapTarget, [west, south, east, north]: MapBounds) =>
  Math.abs((west + east) / 2 - target.longitude) > (east - west) * 0.1 || Math.abs((south + north) / 2 - target.latitude) > (north - south) * 0.1 || Math.abs(Math.log2((east - west) / target.delta)) > 0.8;

const LOCATE_TEXT: Partial<Record<LocateStatus, MessageKey>> = {
  searching: "gps.searching",
  refining: "map.locRefining",
  done: "map.locAccurate",
  weak: "map.locWeak",
  limited: "map.locLimited",
  denied: "map.locDenied",
  disabled: "gps.disabled",
  failed: "gps.error",
};

export default function MapScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapCanvasRef>(null);
  const [categoryId, setCategoryId] = useState("");
  const [selected, setSelected] = useState<MapLocation | null>(null);
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState !== "background");
  const active = focused && appActive;
  const [sheetHeight, setSheetHeight] = useState(0);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s !== "background"));
    return () => sub.remove();
  }, []);

  const markers = useMapMarkers({ initial: INITIAL_BOUNDS, categoryId, active });

  // Карта следует за измерениями, пока пользователь не сдвинул её сам; кнопка «Моё местоположение» наводит всегда
  const aimedAt = useRef<MapTarget | null>(INITIAL);
  const onFix = useCallback((fix: GpsFix, requested: boolean) => {
    if (!requested && !aimedAt.current) return;
    const target = { latitude: fix.latitude, longitude: fix.longitude, delta: deltaFor(fix.accuracy, 0.01) };
    aimedAt.current = target;
    mapRef.current?.centerOn(target);
  }, []);
  const me = useLocateMe(focused, onFix);

  const onBoundsChange = (b: MapBounds) => {
    if (aimedAt.current && movedFrom(aimedAt.current, b) && movedFrom(INITIAL, b)) aimedAt.current = null;
    markers.onBoundsChange(b);
  };

  const changeCategory = (id: string) => {
    setCategoryId(id);
    setSelected(null);
  };

  // Карточка показывает свежие данные места, если они обновились
  const place = selected && (markers.items.find((l) => l.locationId === selected.locationId) ?? selected);

  const locateText = LOCATE_TEXT[me.status];
  const toSettings = me.status === "limited" || (me.status === "denied" && !me.canAskAgain);
  const locateAction = toSettings ? () => void Linking.openSettings() : me.status === "weak" || me.status === "denied" || me.status === "disabled" || me.status === "failed" ? me.locate : null;

  return (
    <View style={{ flex: 1 }}>
      <MapCanvas
        ref={mapRef}
        initial={INITIAL}
        items={markers.items}
        showsUserLocation={me.granted && active}
        topInset={insets.top + 8 + 44}
        bottomInset={place ? sheetHeight + 12 : 0}
        onBoundsChange={onBoundsChange}
        onSelect={setSelected}
        onPressEmpty={() => setSelected(null)}
      />

      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 8 }]}>
        <View pointerEvents="box-none" style={styles.filters}>
          <CategorySelect value={categoryId} onChange={changeCategory} style={styles.pill} />
          <Pressable accessibilityRole={markers.failed ? "button" : undefined} disabled={!markers.failed} onPress={markers.retry} style={styles.pill}>
            {markers.loading ? <ActivityIndicator size="small" color={colors.brandFg} /> : <Ionicons name={markers.failed ? "refresh" : "location"} size={16} color={colors.brandFg} />}
            <T v="label">
              {markers.failed
                ? `${t("map.loadFailedShort")} · ${t("common.retry")}`
                : markers.count
                  ? t("common.places", { n: markers.count })
                  : markers.empty
                    ? t("map.emptyHere")
                    : t("map.loadingAds")}
            </T>
          </Pressable>
          {locateText && (
            <View accessibilityLiveRegion="polite" style={styles.notice}>
              <T v="label" style={{ flexShrink: 1 }}>
                {t(locateText, { n: Number.isFinite(me.accuracy) ? Math.round(me.accuracy) : "?" })}
              </T>
              {locateAction && (
                <Pressable accessibilityRole="button" onPress={locateAction} hitSlop={10}>
                  <T v="label" style={{ color: colors.brandFg, fontFamily: fonts.bold }}>
                    {t(toSettings ? "settings.title" : "common.retry")}
                  </T>
                </Pressable>
              )}
            </View>
          )}
        </View>
        <Pressable accessibilityLabel={t("map.myLocation")} onPress={me.locate} style={styles.round}>
          <Ionicons name="locate" size={22} color={colors.ink900} />
        </Pressable>
      </View>

      {place && (
        <View onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)} style={[styles.sheet, { paddingBottom: 12 }]}>
          <T v="title" numberOfLines={1}>
            {placeName(t, place.name)}
          </T>
          <T v="caption" numberOfLines={1}>
            {t(categoryId ? "map.adsInCategory" : "map.adsOfMax", { ads: t("common.ads", { n: place.activeAdvertisementsCount }), max: place.maxAdvertisements })}
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingTop: 10 }}>
            {place.previews.map((p) => (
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
    filters: { flexShrink: 1, alignItems: "flex-start", gap: 8, marginRight: 8 },
    pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: 14, height: 40, ...shadow.card },
    notice: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, ...shadow.card },
    round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
    sheet: { position: "absolute", left: 12, right: 12, bottom: 12, backgroundColor: colors.surface, borderRadius: radius.xl, padding: 16, ...shadow.card },
    preview: { width: 110, gap: 6 },
    previewImg: { width: 110, height: 110, borderRadius: radius.md, backgroundColor: colors.ink50, overflow: "hidden" },
  }),
);
