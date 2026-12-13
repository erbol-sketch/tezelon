const EARTH_RADIUS_METERS = 6_371_008.8;

const toRad = (deg) => (deg * Math.PI) / 180;

/**
 * Расстояние по формуле гаверсинусов (в метрах) между двумя точками
 * с координатами в градусах.
 */
export const haversineDistanceMeters = (lat1, lng1, lat2, lng2) => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
};

/**
 * GeoJSON Point. ВАЖНО: порядок координат в GeoJSON — [долгота, широта].
 */
export const toGeoPoint = (longitude, latitude) => ({
  type: 'Point',
  coordinates: [Number(longitude), Number(latitude)],
});

export const isValidLongitude = (v) => Number.isFinite(v) && v >= -180 && v <= 180;
export const isValidLatitude = (v) => Number.isFinite(v) && v >= -90 && v <= 90;
