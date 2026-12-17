import { type Ref, useImperativeHandle, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Marker, type Region } from "react-native-maps";
import { T } from "@/components/ui";
import { fonts, useTheme } from "@/theme";
import type { MapLocation, MarkerColor } from "@/types/domain";

/**
 * Отрисовка карты. Этот файл — iOS (Apple Maps через react-native-maps),
 * Android использует MapCanvas.android.tsx (MapLibre + OpenFreeMap) с теми же props.
 * Загрузка данных, карточка места и кнопки находятся в src/app/(tabs)/map.tsx.
 */

/** Видимая область: [запад, юг, восток, север] */
export type MapBounds = [west: number, south: number, east: number, north: number];

export interface MapTarget {
  latitude: number;
  longitude: number;
  /** Размер видимой области в градусах */
  delta: number;
}

export interface MapCanvasRef {
  centerOn(target: MapTarget): void;
}

export interface MapCanvasProps {
  ref?: Ref<MapCanvasRef>;
  initial: MapTarget;
  items: MapLocation[];
  showsUserLocation: boolean;
  /** Отступ сверху, занятый кнопками экрана */
  topInset: number;
  /** Отступ снизу, занятый карточкой места: атрибуция карты остаётся видимой над ней */
  bottomInset: number;
  onBoundsChange(bounds: MapBounds): void;
  onSelect(location: MapLocation): void;
  onPressEmpty(): void;
}

/** Цвета загруженности одинаковы в обеих темах: число на маркере всегда белое. */
const MARKER: Record<MarkerColor, string> = { neutral: "#64748b", green: "#0f7a42", orange: "#ea8a0c", red: "#dc3d43" };

const toRegion = ({ latitude, longitude, delta }: MapTarget): Region => ({ latitude, longitude, latitudeDelta: delta, longitudeDelta: delta });

export function MapCanvas({ ref, initial, items, showsUserLocation, onBoundsChange, onSelect, onPressEmpty }: MapCanvasProps) {
  const mapRef = useRef<MapView>(null);
  const { scheme } = useTheme();

  useImperativeHandle(ref, () => ({ centerOn: (target) => mapRef.current?.animateToRegion(toRegion(target), 400) }), []);

  return (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      initialRegion={toRegion(initial)}
      onRegionChangeComplete={(r) =>
        onBoundsChange([r.longitude - r.longitudeDelta / 2, r.latitude - r.latitudeDelta / 2, r.longitude + r.longitudeDelta / 2, r.latitude + r.latitudeDelta / 2])
      }
      userInterfaceStyle={scheme}
      showsUserLocation={showsUserLocation}
      showsMyLocationButton={false}
      toolbarEnabled={false}
      onPress={onPressEmpty}
    >
      {items.map((l) => (
        <Marker
          // tracksViewChanges выключен ради скорости, поэтому при смене числа или цвета маркер создаётся заново
          key={`${l.locationId}:${l.activeAdvertisementsCount}:${l.markerColor}`}
          coordinate={{ latitude: l.coordinates.coordinates[1], longitude: l.coordinates.coordinates[0] }}
          onPress={(e) => {
            e.stopPropagation();
            onSelect(l);
          }}
          tracksViewChanges={false}
        >
          <View style={[styles.marker, { backgroundColor: MARKER[l.markerColor ?? "neutral"] }]}>
            <T style={styles.markerText}>{l.activeAdvertisementsCount}</T>
          </View>
        </Marker>
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  marker: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
  markerText: { color: "#fff", fontFamily: fonts.bold, fontSize: 13, lineHeight: 16 },
});
