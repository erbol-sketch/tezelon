/**
 * Решение «можно ли разместить листовку» по данным настоящего AR-трекинга (ARKit / ARCore).
 * Чистая функция без зависимостей от Viro — проверяется unit-тестами.
 *
 * Листовка всегда нарисована в центре экрана (см. WallScene.tsx), поэтому её положение здесь не считается:
 * функция отвечает только за то, подходит ли поверхность, на которую сейчас смотрит центр камеры.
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

import type { MessageKey } from "@/i18n/shared";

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
  /** В центре кадра что-то есть, но AR ещё не распознал в этом плоскость */
  | "scanning"
  /** Плоскость найдена, но она не вертикальная */
  | "unsuitable"
  /** Стена найдена, но дальше допустимого расстояния */
  | "tooFar"
  /** Стена найдена, но слишком близко */
  | "tooClose"
  /** Стена найдена на подходящем расстоянии, ждём стабильности */
  | "confirming"
  /** Размещение подтверждено */
  | "ready";

export type TrackingIssue = "motion" | "features" | "light";

export interface PlacementState {
  status: PlacementStatus;
  /** Расстояние до стены, м (если стена в кадре) */
  distance: number | null;
  /** Время (мс), с которого непрерывно выполняются условия размещения */
  okSince: number | null;
  /** Точка стены, вокруг которой прицел должен удерживаться для подтверждения */
  steadyAt: Vec3 | null;
  /** Направление стены (°), для которой идёт или получено подтверждение */
  wallYaw: number | null;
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
  /** Ближе 15 см трекинг ненадёжен */
  minDistance: 0.15,
  /** Сколько условия должны выполняться подряд, прежде чем контур станет зелёным */
  confirmMs: 400,
  /** Короткие пропуски hit-test (дрожание) не сбрасывают найденную стену */
  hitGraceMs: 350,
  /** Пока идёт подтверждение, прицел не должен уходить дальше, м */
  steadyRadius: 0.05,
  /** Стена под другим углом (°) — это другая стена: нужно новое подтверждение */
  sameWallAngle: 20,
  /** Насколько нормаль может отклоняться от горизонтали, чтобы поверхность считалась вертикальной, ° */
  maxWallTilt: 15,
  /** Для съёмки попадание в стену должно быть не старше этого */
  captureMs: 250,
} as const;

/** Только попадание в границы реально обнаруженной плоскости. Оценочные плоскости и облако точек не подходят. */
const WALL_HIT_TYPES = new Set(["ExistingPlaneUsingExtent"]);

export const initialPlacement: PlacementState = {
  status: "initializing",
  distance: null,
  okSince: null,
  steadyAt: null,
  wallYaw: null,
  lastHitAt: null,
  missSince: null,
  trackingIssue: null,
  everTracked: false,
};

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isFiniteVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n));

const RAD = Math.PI / 180;
/** Разница углов в диапазоне −180…180° */
const angleDiff = (to: number, from: number) => ((((to - from) % 360) + 540) % 360) - 180;

/**
 * Направление стены (°): поворот вокруг вертикали, при котором ось +Z смотрит от стены на камеру.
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

const reset = { distance: null, okSince: null, steadyAt: null, wallYaw: null } as const;

/** Следующее состояние размещения по данным кадра. */
export function nextPlacement(prev: PlacementState, f: FrameInput): PlacementState {
  const R = PLACEMENT_RULES;
  // Без нормального трекинга никакие измерения не считаются достоверными
  if (!f.trackingNormal) {
    return { ...prev, ...reset, status: prev.everTracked ? "lost" : "initializing", trackingIssue: f.trackingIssue ?? null };
  }

  const cam = f.cameraPosition;
  let best: { position: Vec3; yaw: number; d: number } | null = null;
  let tilted = false;
  let unrecognized = false;
  if (isFiniteVec(cam) && f.hits) {
    for (const h of f.hits) {
      if (!isFiniteVec(h.transform?.position) || !isFiniteVec(h.transform?.rotation)) continue;
      if (!WALL_HIT_TYPES.has(h.type) || !f.hasVerticalPlane) {
        unrecognized = true;
        continue;
      }
      const yaw = wallYaw(h.transform.rotation, h.transform.position, cam);
      if (yaw === null) {
        tilted = true;
        continue;
      }
      const d = dist(cam, h.transform.position);
      if (!best || d < best.d) best = { position: h.transform.position, yaw, d };
    }
  }

  if (!best) {
    const missed = { ...prev, missSince: prev.missSince ?? f.now, trackingIssue: null, everTracked: true };
    // Короткий пропуск — сохраняем найденную стену, но canCapture без свежего попадания съёмку не разрешит
    if (prev.distance !== null && prev.lastHitAt !== null && f.now - prev.lastHitAt <= R.hitGraceMs) return missed;
    return { ...missed, ...reset, status: tilted ? "unsuitable" : unrecognized ? "scanning" : "searching" };
  }

  const seen = { distance: best.d, wallYaw: best.yaw, lastHitAt: f.now, missSince: null, trackingIssue: null, everTracked: true };
  if (best.d > R.maxDistance || best.d < R.minDistance) {
    return { ...seen, status: best.d > R.maxDistance ? "tooFar" : "tooClose", okSince: null, steadyAt: null };
  }

  const sameWall = prev.wallYaw !== null && Math.abs(angleDiff(best.yaw, prev.wallYaw)) <= R.sameWallAngle;
  // После подтверждения можно плавно вести телефон вдоль той же стены, до подтверждения — держать ровно
  const steady = sameWall && (prev.status === "ready" || (prev.steadyAt !== null && dist(prev.steadyAt, best.position) <= R.steadyRadius));
  const okSince = steady && prev.okSince !== null ? prev.okSince : f.now;
  const steadyAt = steady && prev.steadyAt !== null ? prev.steadyAt : best.position;
  return { ...seen, status: f.now - okSince >= R.confirmMs ? "ready" : "confirming", okSince, steadyAt };
}

const ISSUE_HINT: Record<TrackingIssue, MessageKey> = {
  motion: "ar.fast",
  features: "ar.plain",
  light: "ar.dark",
};

const STATUS_HINT: Record<Exclude<PlacementStatus, "lost">, MessageKey> = {
  initializing: "ar.starting",
  searching: "ar.noWall",
  scanning: "ar.scanning",
  unsuitable: "ar.unsuitable",
  tooFar: "ar.tooFar",
  tooClose: "ar.tooClose",
  confirming: "ar.hold",
  ready: "ar.ready",
};

/** Понятная причина текущего цвета рамки (ключ словаря). */
export function placementHint(s: PlacementState): MessageKey {
  if (s.trackingIssue) return ISSUE_HINT[s.trackingIssue];
  return s.status === "lost" ? "ar.lost" : STATUS_HINT[s.status];
}

/** Съёмка разрешена только при подтверждённом размещении и свежем попадании в стену. */
export function canCapture(s: PlacementState, now: number): boolean {
  return s.status === "ready" && s.missSince === null && s.lastHitAt !== null && now - s.lastHitAt <= PLACEMENT_RULES.captureMs;
}
