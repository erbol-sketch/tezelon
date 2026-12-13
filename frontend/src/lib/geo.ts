/**
 * Проекция координат [lng, lat] на иллюстрацию карты (проценты контейнера).
 * Пока нет картографического провайдера: взаимное расположение поверхностей сохраняется,
 * но подложка — условная схема города, а не реальные улицы.
 */
export function makeProjector(points: Array<[number, number]>, padding = 0.12) {
  const MIN_SPAN = 0.01; // ≈ 1 км: одна-две близкие поверхности не растягиваются на весь экран
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const cx = points.length ? (Math.min(...lngs) + Math.max(...lngs)) / 2 : 0;
  const cy = points.length ? (Math.min(...lats) + Math.max(...lats)) / 2 : 0;
  const spanX = Math.max(points.length ? Math.max(...lngs) - Math.min(...lngs) : 0, MIN_SPAN);
  const spanY = Math.max(points.length ? Math.max(...lats) - Math.min(...lats) : 0, MIN_SPAN);
  const inner = 1 - padding * 2;

  return ([lng, lat]: [number, number]) => ({
    x: (0.5 + ((lng - cx) / spanX) * inner) * 100,
    y: (0.5 - ((lat - cy) / spanY) * inner) * 100,
  });
}
