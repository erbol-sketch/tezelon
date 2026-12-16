/**
 * Решение «можно ли разместить листовку» по данным настоящего AR-трекинга (ARKit / ARCore).
 * Чистая функция без зависимостей от Viro — проверяется unit-тестами.
 *
 * Входные данные каждого кадра:
 * - состояние трекинга (только NORMAL считается надёжным);
 * - результаты hit-test луча из центра камеры по обнаруженным плоскостям.
 *   Сессия настроена на обнаружение ТОЛЬКО вертикальных плоскостей, поэтому попадание
 *   в "ExistingPlaneUsingExtent" — это попадание в границы найденной стены;
 * - положение камеры в мировых координатах (метры).
 *
 * Расстояние = длина отрезка «камера → точка попадания на стене». Это измерение AR-трекинга,
 * а не GPS: GPS проверяет местоположение отдельно (backend).
 */

export type Vec3 = [number, number, number];

export interface HitResult {
  type: string;
  transform: { position: Vec3; rotation: Vec3 };
}

export type PlacementStatus =
  /** AR-сессия запускается, трекинг ещё не стабилен */
  | "initializing"
  /** Трекинг потерян или ограничен */
  | "lost"
  /** Стена в центре кадра не найдена */
  | "searching"
  /** Стена найдена, но дальше допустимого расстояния */
  | "tooFar"
  /** Стена найдена на подходящем расстоянии, ждём стабильности */
  | "confirming"
  /** Размещение подтверждено */
  | "ready";

export interface PlacementState {
  status: PlacementStatus;
  /** Расстояние до стены, м (если стена в кадре) */
  distance: number | null;
  /** Поза листовки на стене (мировые координаты), если стена найдена */
  pose: { position: Vec3; rotation: Vec3 } | null;
  /** Время (мс), с которого непрерывно выполняются условия размещения */
  okSince: number | null;
  /** Время последнего попадания в стену */
  lastHitAt: number | null;
  /** Был ли трекинг нормальным хотя бы раз (для подсказки при запуске) */
  everTracked: boolean;
}

export const PLACEMENT_RULES = {
  maxDistance: 1.0,
  /** Ближе 15 см листовка не помещается в кадр, а трекинг на таком расстоянии ненадёжен */
  minDistance: 0.15,
  /** Сколько условия должны выполняться подряд, прежде чем контур станет зелёным */
  confirmMs: 400,
  /** Короткие пропуски hit-test (дрожание) не сбрасывают найденную стену */
  hitGraceMs: 350,
  /** Сглаживание позиции листовки, 0..1 (доля нового значения) */
  smoothing: 0.35,
} as const;

/** Только попадание в границы реально обнаруженной плоскости. Оценочные плоскости и облако точек не подходят. */
const WALL_HIT_TYPES = new Set(["ExistingPlaneUsingExtent"]);

export const initialPlacement: PlacementState = {
  status: "initializing",
  distance: null,
  pose: null,
  okSince: null,
  lastHitAt: null,
  everTracked: false,
};

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const isFiniteVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n));

export interface FrameInput {
  now: number;
  trackingNormal: boolean;
  /** Обнаружена хотя бы одна вертикальная плоскость (событие якоря с alignment "Vertical") */
  hasVerticalPlane: boolean;
  cameraPosition: Vec3 | null;
  hits: HitResult[] | null;
}

/** Следующее состояние размещения по данным кадра. */
export function nextPlacement(prev: PlacementState, f: FrameInput): PlacementState {
  // Без нормального трекинга никакие измерения не считаются достоверными
  if (!f.trackingNormal) {
    return { ...prev, status: prev.everTracked ? "lost" : "initializing", okSince: null, distance: null };
  }

  const cam = f.cameraPosition;
  let best: { position: Vec3; rotation: Vec3; d: number } | null = null;
  if (cam && f.hasVerticalPlane && f.hits) {
    for (const h of f.hits) {
      if (!WALL_HIT_TYPES.has(h.type) || !isFiniteVec(h.transform?.position) || !isFiniteVec(h.transform?.rotation)) continue;
      const d = dist(cam, h.transform.position);
      if (!best || d < best.d) best = { position: h.transform.position, rotation: h.transform.rotation, d };
    }
  }

  if (!best) {
    // Короткий пропуск — сохраняем стену, но не подтверждаем размещение новыми данными
    const withinGrace = prev.lastHitAt !== null && f.now - prev.lastHitAt <= PLACEMENT_RULES.hitGraceMs && prev.pose !== null;
    if (withinGrace) return { ...prev, everTracked: true };
    return { ...prev, status: "searching", distance: null, pose: null, okSince: null, lastHitAt: prev.lastHitAt, everTracked: true };
  }

  const position = prev.pose ? lerp(prev.pose.position, best.position, PLACEMENT_RULES.smoothing) : best.position;
  const pose = { position, rotation: best.rotation };
  const inRange = best.d <= PLACEMENT_RULES.maxDistance && best.d >= PLACEMENT_RULES.minDistance;

  if (!inRange) {
    return { status: "tooFar", distance: best.d, pose, okSince: null, lastHitAt: f.now, everTracked: true };
  }

  const okSince = prev.okSince ?? f.now;
  const status: PlacementStatus = f.now - okSince >= PLACEMENT_RULES.confirmMs ? "ready" : "confirming";
  return { status, distance: best.d, pose, okSince, lastHitAt: f.now, everTracked: true };
}

/** Короткая подсказка пользователю. */
export function placementHint(s: PlacementState): string {
  switch (s.status) {
    case "initializing":
      return "Наведите камеру на стену";
    case "lost":
      return "Не удалось определить поверхность. Попробуйте немного изменить положение телефона";
    case "searching":
      return "Наведите камеру на стену";
    case "tooFar":
      return s.distance !== null && s.distance < PLACEMENT_RULES.minDistance ? "Слишком близко — отойдите чуть назад" : "Подойдите немного ближе";
    case "confirming":
      return "Стена найдена — держите телефон ровно";
    case "ready":
      return "Стена найдена — можно разместить";
  }
}

/** Съёмка разрешена только при подтверждённом размещении и свежем попадании в стену. */
export function canCapture(s: PlacementState, now: number): boolean {
  return s.status === "ready" && s.lastHitAt !== null && now - s.lastHitAt <= 250;
}
