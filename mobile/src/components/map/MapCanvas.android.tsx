import { Camera, type CameraRef, GeoJSONSource, type GeoJSONSourceRef, Layer, Map, type PressEventWithFeatures, UserLocation } from "@maplibre/maplibre-react-native";
import { useImperativeHandle, useMemo, useRef } from "react";
import { Linking, type NativeSyntheticEvent, StyleSheet, useWindowDimensions, View } from "react-native";
import { T } from "@/components/ui";
import { fonts, radius, themed, useTheme } from "@/theme";
import type { MarkerColor } from "@/types/domain";
import type { MapCanvasProps, MapTarget } from "./MapCanvas";

/** Бесплатные стили OpenFreeMap: ключ и регистрация не нужны. SLA нет — при проблемах достаточно заменить эти адреса. */
const MAP_STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" } as const;

/** Атрибуция обязательна по условиям OpenMapTiles и OpenStreetMap — не удалять и не скрывать. */
const ATTRIBUTION = [
  { label: "OpenFreeMap", url: "https://openfreemap.org" },
  { label: "© OpenMapTiles", url: "https://www.openmaptiles.org/" },
  { label: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
];

/** Цвета загруженности одинаковы в обеих темах: число на маркере всегда белое. */
const MARKER: Record<MarkerColor, string> = { neutral: "#64748b", green: "#0f7a42", orange: "#ea8a0c", red: "#dc3d43" };

/** Масштаб, при котором область шириной delta градусов занимает ширину экрана (тайл MapLibre — 512 dp). */
const zoomFor = (delta: number, width: number) => Math.log2((360 * width) / (512 * delta));

export function MapCanvas({ ref, initial, items, showsUserLocation, topInset, bottomInset, onBoundsChange, onSelect, onPressEmpty }: MapCanvasProps) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { scheme } = useTheme();
  const cameraRef = useRef<CameraRef>(null);
  const sourceRef = useRef<GeoJSONSourceRef>(null);
  const ready = useRef(false);
  const pending = useRef<MapTarget | null>(null);

  const moveTo = ({ latitude, longitude, delta }: MapTarget) =>
    cameraRef.current?.easeTo({ center: [longitude, latitude], zoom: zoomFor(delta, width), duration: 400 });

  // До загрузки карты камера игнорирует команды: запоминаем последнюю и выполняем, когда карта готова
  useImperativeHandle(ref, () => ({
    centerOn: (target) => {
      if (ready.current) moveTo(target);
      else pending.current = target;
    },
  }));

  const handleReady = () => {
    ready.current = true;
    if (pending.current) moveTo(pending.current);
    pending.current = null;
  };

  const data = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: "FeatureCollection",
      features: items.map((l) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: l.coordinates.coordinates },
        properties: { locationId: l.locationId, count: l.activeAdvertisementsCount, color: MARKER[l.markerColor ?? "neutral"] },
      })),
    }),
    [items],
  );

  const handleMarkerPress = async (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation();
    const { features, lngLat } = e.nativeEvent;
    // В область касания могут попасть соседние маркеры — берём ближайший к пальцу
    const distance = (f: GeoJSON.Feature) => {
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
      return Math.hypot((lng - lngLat[0]) * Math.cos((lat * Math.PI) / 180), lat - lngLat[1]);
    };
    const nearest = features.filter((f) => f.geometry.type === "Point").sort((a, b) => distance(a) - distance(b))[0];
    if (!nearest) return;

    const clusterId = nearest.properties?.cluster_id;
    if (clusterId !== undefined) {
      const center = (nearest.geometry as GeoJSON.Point).coordinates as [number, number];
      try {
        const zoom = await sourceRef.current?.getClusterExpansionZoom(Number(clusterId));
        if (zoom !== undefined) cameraRef.current?.easeTo({ center, zoom, duration: 400 });
      } catch {
        // Данные обновились, и такого кластера больше нет — новый уже на карте
      }
      return;
    }
    const location = items.find((l) => l.locationId === nearest.properties?.locationId);
    if (location) onSelect(location);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLE[scheme]}
        logo={false}
        scaleBar={false}
        attribution
        attributionPosition={{ bottom: bottomInset + 8, right: 8 }}
        compassPosition={{ top: topInset + 8, right: 16 }}
        onDidFinishLoadingMap={handleReady}
        onRegionDidChange={(e) => onBoundsChange(e.nativeEvent.bounds)}
        onPress={onPressEmpty}
      >
        <Camera ref={cameraRef} initialViewState={{ center: [initial.longitude, initial.latitude], zoom: zoomFor(initial.delta, width) }} />

        <GeoJSONSource
          ref={sourceRef}
          id="ads"
          data={data}
          cluster
          clusterRadius={50}
          clusterMaxZoom={17}
          clusterProperties={{ count: [["+", ["accumulated"], ["get", "count"]], ["get", "count"]] }}
          onPress={handleMarkerPress}
        >
          {/* Кластер — зелёный круг с суммой объявлений, одиночное место — цвет загруженности и белая обводка */}
          <Layer
            id="ads-circle"
            type="circle"
            paint={{
              "circle-color": ["case", ["has", "point_count"], MARKER.green, ["get", "color"]],
              "circle-radius": ["case", ["has", "point_count"], 22, 13],
              "circle-stroke-color": ["case", ["has", "point_count"], "rgba(22, 163, 74, 0.25)", "#ffffff"],
              "circle-stroke-width": ["case", ["has", "point_count"], 6, 2],
            }}
          />
          <Layer
            id="ads-count"
            type="symbol"
            layout={{
              "text-field": ["to-string", ["get", "count"]],
              "text-font": ["Noto Sans Bold"],
              "text-size": 13,
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            }}
            paint={{ "text-color": "#ffffff" }}
          />
        </GeoJSONSource>

        {showsUserLocation && <UserLocation accuracy />}
      </Map>

      <View style={[styles.attribution, { bottom: bottomInset + 8 }]}>
        {ATTRIBUTION.map((a) => (
          <T key={a.url} accessibilityRole="link" onPress={() => Linking.openURL(a.url).catch(() => undefined)} style={styles.attributionText}>
            {a.label}
          </T>
        ))}
      </View>
    </View>
  );
}

const useStyles = themed(({ colors }) =>
  StyleSheet.create({
    attribution: { position: "absolute", left: 8, flexDirection: "row", gap: 6, backgroundColor: colors.glass, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 },
    attributionText: { color: colors.ink700, fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
  }),
);
