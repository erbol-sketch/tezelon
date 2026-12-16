import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import MapView, { Marker, type Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMapLocations } from "@/api/services";
import { EmptyState, T } from "@/components/ui";
import { pluralize } from "@/lib/format";
import { colors, fonts, radius, shadow } from "@/theme";
import type { MapLocation, MarkerColor } from "@/types/domain";

/** Ташкент — стартовая область, пока нет координат пользователя. */
const INITIAL: Region = { latitude: 41.3111, longitude: 69.2797, latitudeDelta: 0.08, longitudeDelta: 0.08 };

const MARKER: Record<MarkerColor, string> = { neutral: "#64748b", green: colors.brand600, orange: "#ea8a0c", red: colors.danger600 };

const clamp = (n: number, lim: number) => Math.max(-lim, Math.min(lim, n));
const bboxOf = (r: Region) =>
  [
    clamp(r.longitude - r.longitudeDelta / 2, 180),
    clamp(r.latitude - r.latitudeDelta / 2, 90),
    clamp(r.longitude + r.longitudeDelta / 2, 180),
    clamp(r.latitude + r.latitudeDelta / 2, 90),
  ]
    .map((n) => n.toFixed(5))
    .join(",");

const mapsAvailable = Platform.OS !== "android" || Boolean(Constants.expoConfig?.extra?.androidMapsEnabled);

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>(INITIAL);
  const [items, setItems] = useState<MapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<MapLocation | null>(null);
  const [hasLocation, setHasLocation] = useState(false);

  // Загружаем только видимую область, с задержкой после остановки карты
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      getMapLocations({ bbox: bboxOf(region) }, controller.signal)
        .then((r) => {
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
  }, [region]);

  // Если доступ к геолокации уже дан — центрируем на пользователе (без запроса разрешения при открытии карты)
  useEffect(() => {
    Location.getForegroundPermissionsAsync()
      .then(async (p) => {
        if (!p.granted) return;
        setHasLocation(true);
        const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        mapRef.current?.animateToRegion({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 400);
      })
      .catch(() => undefined);
  }, []);

  const locateMe = useCallback(async () => {
    const p = await Location.requestForegroundPermissionsAsync();
    if (!p.granted) return;
    setHasLocation(true);
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    mapRef.current?.animateToRegion({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 400);
  }, []);

  if (!mapsAvailable) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <EmptyState icon="map-outline" title="Карта не настроена" text="Для карты на Android нужен ключ Google Maps в сборке приложения." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={INITIAL}
        onRegionChangeComplete={setRegion}
        showsUserLocation={hasLocation}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onPress={() => setSelected(null)}
      >
        {items.map((l) => (
          <Marker
            key={l.locationId}
            coordinate={{ latitude: l.coordinates.coordinates[1], longitude: l.coordinates.coordinates[0] }}
            onPress={(e) => {
              e.stopPropagation();
              setSelected(l);
            }}
            tracksViewChanges={false}
          >
            <View style={[styles.marker, { backgroundColor: MARKER[l.markerColor ?? "neutral"] }]}>
              <T style={styles.markerText}>{l.activeAdvertisementsCount}</T>
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={[styles.top, { top: insets.top + 8 }]}>
        <View style={styles.pill}>
          {loading ? <ActivityIndicator size="small" color={colors.brand600} /> : <Ionicons name="location" size={16} color={colors.brand600} />}
          <T v="label">{failed ? "Не удалось загрузить" : items.length ? pluralize(items.length, ["место", "места", "мест"]) : "Здесь пока пусто"}</T>
        </View>
        <Pressable accessibilityLabel="Моё местоположение" onPress={locateMe} style={styles.round}>
          <Ionicons name="locate" size={22} color={colors.ink900} />
        </Pressable>
      </View>

      {selected && (
        <View style={[styles.sheet, { paddingBottom: 12 }]}>
          <T v="title" numberOfLines={1}>
            {selected.name}
          </T>
          <T v="caption" numberOfLines={1}>
            {pluralize(selected.activeAdvertisementsCount, ["объявление", "объявления", "объявлений"])} из {selected.maxAdvertisements}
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

const styles = StyleSheet.create({
  marker: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
  markerText: { color: "#fff", fontFamily: fonts.bold, fontSize: 13, lineHeight: 16 },
  top: { position: "absolute", left: 12, right: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderRadius: radius.full, paddingHorizontal: 14, height: 40, ...shadow.card },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
  sheet: { position: "absolute", left: 12, right: 12, bottom: 12, backgroundColor: colors.surface, borderRadius: radius.xl, padding: 16, ...shadow.card },
  preview: { width: 110, gap: 6 },
  previewImg: { width: 110, height: 110, borderRadius: radius.md, backgroundColor: colors.ink50, overflow: "hidden" },
});
