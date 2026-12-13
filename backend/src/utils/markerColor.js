/**
 * Цвет маркера на карте по количеству активных объявлений на поверхности:
 *  0       — локация не возвращается (null)
 *  1–2     — neutral
 *  3–5     — green
 *  6–10    — orange
 *  11–20   — red
 */
export const MARKER_COLORS = Object.freeze({
  NEUTRAL: 'neutral',
  GREEN: 'green',
  ORANGE: 'orange',
  RED: 'red',
});

export const getMarkerColor = (activeCount) => {
  const count = Number(activeCount);
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count <= 2) return MARKER_COLORS.NEUTRAL;
  if (count <= 5) return MARKER_COLORS.GREEN;
  if (count <= 10) return MARKER_COLORS.ORANGE;
  return MARKER_COLORS.RED;
};
