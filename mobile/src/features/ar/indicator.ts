/**
 * Плавное переключение подсветки листовки: 0 — красный, 1 — зелёный. Чистые функции — проверяются unit-тестами.
 *
 * Переход асимметричный: в красный — почти мгновенно (телефон сдвинули — блокировка видна сразу),
 * в зелёный — мягко. Состояние кнопки от анимации не зависит: она следует за placement без задержки.
 */
export const INDICATOR_RULES = {
  /** Полный переход в зелёный, мс */
  toGreenMs: 220,
  /** Полный переход в красный, мс */
  toRedMs: 90,
  /** Появление / исчезновение листовки, мс */
  fadeInMs: 160,
  fadeOutMs: 220,
} as const;

/** Значение после шага dtMs в сторону target с постоянной скоростью (1 / durationMs). */
export function approach(current: number, target: number, dtMs: number, upMs: number, downMs: number): number {
  if (!(dtMs > 0)) return current;
  if (current < target) return Math.min(target, current + dtMs / upMs);
  if (current > target) return Math.max(target, current - dtMs / downMs);
  return current;
}

export const stepGlow = (current: number, green: boolean, dtMs: number) =>
  approach(current, green ? 1 : 0, dtMs, INDICATOR_RULES.toGreenMs, INDICATOR_RULES.toRedMs);

export const stepPresence = (current: number, shown: boolean, dtMs: number) =>
  approach(current, shown ? 1 : 0, dtMs, INDICATOR_RULES.fadeInMs, INDICATOR_RULES.fadeOutMs);
