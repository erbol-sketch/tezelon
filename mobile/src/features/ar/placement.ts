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
 * Листовка стоит вертикально: из hit-test берётся только нормаль стены, «верх» — вертикаль мира.
 * После подтверждения поза фиксируется (locked) и не следует за дрожанием камеры.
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

export type TrackingIssue = "motion" | "features" | "light";

export interface PlacementState {
  status: PlacementStatus;
  /** Расстояние до стены, м (если стена в кадре) */
  distance: number | null;
  /** Поза листовки на стене (мировые координаты), если стена найдена */
  pose: { position: Vec3; rotation: Vec3 } | null;
  /** Время (мс), с которого непрерывно выполняются условия размещения */
  okSince: number | null;
  /** Точка стены, вокруг которой прицел должен удерживаться для подтверждения */
  steadyAt: Vec3 | null;
  /** Размещение подтверждено хотя бы раз, листовка закреплена на этом месте стены */
  locked: boolean;
  /** Время последнего попадания в стену */
  lastHitAt: number | null;
  /** Время первого из идущих подряд промахов */
  missSince: number | null;
  /** Причина плохого трекинга от ARKit / ARCore */
  trackingIssue: TrackingIssue | null;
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
  /** Сколько промахов подряд листовка остаётся видимой (с красным контуром): до и после закрепления */
  keepPoseMs: 1500,
  keepLockedPoseMs: 5000,
  /** Постоянная времени сглаживания; не зависит от частоты hit-test */
  smoothingMs: 80,
  /** Пока идёт подтверждение, прицел не должен уходить дальше, м */
  steadyRadius: 0.05,
  /** Закреплённая листовка переносится, если прицел ушёл дальше этой доли расстояния до стены (но не меньше минимума), — так она остаётся в кадре */
  releaseRatio: 0.15,
  releaseMin: 0.06,
  /** …или если прицел попал на стену под другим углом, ° */
  releaseAngle: 20,
  /** ARCore уточняет глубину стены: закреплённая листовка сдвигается по нормали, только если отстала больше, м */
  depthTolerance: 0.02,
  /** Насколько нормаль может отклоняться от горизонтали, чтобы поверхность считалась вертикальной, ° */
  maxWallTilt: 15,
} as const;

/** Только попадание в границы реально обнаруженной плоскости. Оценочные плоскости и облако точек не подходят. */
const WALL_HIT_TYPES = new Set(["ExistingPlaneUsingExtent"]);

export const initialPlacement: PlacementState = {
  status: "initializing",
  distance: null,
  pose: null,
  okSince: null,
  steadyAt: null,
  locked: false,
  lastHitAt: null,
  missSince: null,
  trackingIssue: null,
  everTracked: false,
};

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const isFiniteVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n));

const RAD = Math.PI / 180;
/** Разница углов в диапазоне −180…180° */
const angleDiff = (to: number, from: number) => ((((to - from) % 360) + 540) % 360) - 180;

/**
 * Поворот листовки вокруг вертикали (°), при котором её лицевая сторона (+Z) смотрит от стены на камеру.
 * null — поверхность не вертикальная.
 *
 * Полный поворот из hit-test использовать нельзя: ARCore направляет ось X перпендикулярно лучу камеры,
 * поэтому «верх» зависит от наклона телефона. Надёжна только локальная ось Y — нормаль плоскости.
 * Viro передаёт углы Эйлера в порядке R = Rz · Ry · Rx; ниже — второй столбец этой матрицы.
 */
export function wallYaw(rotation: Vec3, hit: Vec3, camera: Vec3): number | null {
  const [x, y, z] = rotation.map((a) => a * RAD);
  const nx = Math.cos(z) * Math.sin(y) * Math.sin(x) - Math.sin(z) * Math.cos(x);
  const ny = Math.sin(z) * Math.sin(y) * Math.sin(x) + Math.cos(z) * Math.cos(x);
  const nz = Math.cos(y) * Math.sin(x);
  if (Math.abs(ny) > Math.sin(PLACEMENT_RULES.maxWallTilt * RAD)) return null;
  const facing = nx * (camera[0] - hit[0]) + nz * (camera[2] - hit[2]) >= 0 ? 1 : -1;
  return Math.atan2(nx * facing, nz * facing) / RAD;
}

export interface FrameInput {
  now: number;
  trackingNormal: boolean;
  /** Обнаружена хотя бы одна вертикальная плоскость (событие якоря с alignment "Vertical") */
  hasVerticalPlane: boolean;
  cameraPosition: Vec3 | null;
  hits: HitResult[] | null;
  trackingIssue?: TrackingIssue | null;
}

/** Следующее состояние размещения по данным кадра. */
export function nextPlacement(prev: PlacementState, f: FrameInput): PlacementState {
  const R = PLACEMENT_RULES;
  // Без нормального трекинга никакие измерения не считаются достоверными
  if (!f.trackingNormal) {
    return { ...prev, status: prev.everTracked ? "lost" : "initializing", okSince: null, steadyAt: null, distance: null, trackingIssue: f.trackingIssue ?? null };
  }

  const cam = f.cameraPosition;
  let best: { position: Vec3; yaw: number; d: number } | null = null;
  if (isFiniteVec(cam) && f.hasVerticalPlane && f.hits) {
    for (const h of f.hits) {
      if (!WALL_HIT_TYPES.has(h.type) || !isFiniteVec(h.transform?.position) || !isFiniteVec(h.transform?.rotation)) continue;
      const d = dist(cam, h.transform.position);
      if (best && d >= best.d) continue;
      const yaw = wallYaw(h.transform.rotation, h.transform.position, cam);
      if (yaw !== null) best = { position: h.transform.position, yaw, d };
    }
  }

  if (!cam || !best) {
    const missSince = prev.missSince ?? f.now;
    const missed = { ...prev, missSince, trackingIssue: null, everTracked: true };
    // Короткий пропуск — сохраняем стену, но не подтверждаем размещение новыми данными
    if (prev.pose && prev.lastHitAt !== null && f.now - prev.lastHitAt <= R.hitGraceMs) return missed;
    // Длинный — подтверждение сброшено, но листовка ещё видна, чтобы не мигать
    const keep = prev.pose !== null && f.now - missSince <= (prev.locked ? R.keepLockedPoseMs : R.keepPoseMs);
    return { ...missed, status: "searching", distance: null, okSince: null, steadyAt: null, pose: keep ? prev.pose : null, locked: keep && prev.locked };
  }

  const t = prev.lastHitAt === null ? 1 : 1 - Math.exp(-Math.max(0, f.now - prev.lastHitAt) / R.smoothingMs);
  const old = prev.pose;
  const locked =
    prev.locked &&
    old !== null &&
    dist(old.position, best.position) <= Math.max(R.releaseMin, best.d * R.releaseRatio) &&
    Math.abs(angleDiff(best.yaw, old.rotation[1])) <= R.releaseAngle;

  let pose: { position: Vec3; rotation: Vec3 };
  if (!old) {
    pose = { position: best.position, rotation: [0, best.yaw, 0] };
  } else if (locked) {
    // Тот же объект позы — Viro не двигает узел, его удерживает якорь ARCore / ARKit
    pose = old;
    const n: Vec3 = [Math.sin(old.rotation[1] * RAD), 0, Math.cos(old.rotation[1] * RAD)];
    const depth = (best.position[0] - old.position[0]) * n[0] + (best.position[2] - old.position[2]) * n[2];
    if (Math.abs(depth) > R.depthTolerance) {
      pose = { position: [old.position[0] + n[0] * depth * t, old.position[1], old.position[2] + n[2] * depth * t], rotation: old.rotation };
    }
  } else {
    pose = { position: lerp(old.position, best.position, t), rotation: [0, old.rotation[1] + angleDiff(best.yaw, old.rotation[1]) * t, 0] };
  }

  // Для закреплённой листовки в пределах метра должны быть и точка прицела, и сама листовка
  const distance = locked ? Math.max(best.d, dist(cam, pose.position)) : best.d;
  const seen = { distance, pose, locked, lastHitAt: f.now, missSince: null, trackingIssue: null, everTracked: true };

  if (distance > R.maxDistance || best.d < R.minDistance) {
    return { ...seen, status: "tooFar", okSince: null, steadyAt: null };
  }

  const steady = locked || (prev.steadyAt !== null && dist(prev.steadyAt, best.position) <= R.steadyRadius);
  const okSince = steady && prev.okSince !== null ? prev.okSince : f.now;
  const steadyAt = steady && prev.steadyAt !== null ? prev.steadyAt : best.position;
  const ready = f.now - okSince >= R.confirmMs;
  return { ...seen, status: ready ? "ready" : "confirming", okSince, steadyAt, locked: locked || ready };
}

const ISSUE_HINT: Record<TrackingIssue, string> = {
  motion: "Слишком быстрое движение — ведите телефон медленнее",
  features: "Стена слишком однотонная — наведите камеру на участок с рисунком, углом или швом",
  light: "Слишком темно — нужно больше света",
};

/** Короткая подсказка пользователю. */
export function placementHint(s: PlacementState): string {
  switch (s.status) {
    case "initializing":
      return "Наведите камеру на стену";
    case "lost":
      return s.trackingIssue ? ISSUE_HINT[s.trackingIssue] : "Не удалось определить поверхность. Попробуйте немного изменить положение телефона";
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
