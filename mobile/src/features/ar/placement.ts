/**
 * Решение «можно ли разместить листовку» по данным настоящего AR-трекинга (ARKit / ARCore).
 * Чистая функция без зависимостей от Viro — проверяется unit-тестами.
 *
 * Обнаружение стены для размещения НЕ требуется (временно отключено: оно срабатывало ненадёжно).
 * Размещение разрешено («ready», зелёный), когда непрерывно в течение confirmMs:
 * - трекинг нормальный;
 * - камера неподвижна (cameraStill из motion.ts).
 * Движение или потеря трекинга сразу снимает «ready» (красный); после этого снова нужна полная выдержка.
 *
 * Где стоит листовка (цель для stabilizer.ts):
 * - если прицел попал в обнаруженную вертикальную стену в пределах 15 см…1 м — на этой стене;
 * - иначе — перед камерой на floatDistance, вертикально, лицом к камере.
 * Стена влияет только на положение листовки, но не на то, можно ли размещать.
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
  /** Телефон движется или неподвижность ещё подтверждается */
  | "confirming"
  /** Размещение подтверждено */
  | "ready";

export type TrackingIssue = "motion" | "features" | "light";

export interface PlacementState {
  status: PlacementStatus;
  /** Расстояние до стены, м (только если листовка стоит на обнаруженной стене) */
  distance: number | null;
  /** Время (мс), с которого камера непрерывно неподвижна */
  okSince: number | null;
  /** Точка, где стоит листовка: на стене или перед камерой */
  aim: Vec3 | null;
  /** Направление листовки (°): поворот вокруг вертикали, лицевая сторона к камере */
  wallYaw: number | null;
  /** Время последнего кадра с позой камеры (по нему проверяется свежесть данных при съёмке) */
  seenAt: number | null;
  /** Причина плохого трекинга от ARKit / ARCore */
  trackingIssue: TrackingIssue | null;
  /** Был ли трекинг нормальным хотя бы раз (для подсказки при запуске) */
  everTracked: boolean;
  /** Камера неподвижна по данным motion.ts (в последнем кадре) */
  cameraStill: boolean;
}

export const PLACEMENT_RULES = {
  /** Стена дальше или ближе этого не используется для позы листовки — листовка ставится перед камерой, м */
  maxDistance: 1.0,
  minDistance: 0.15,
  /** Без стены листовка стоит перед камерой на таком расстоянии, м */
  floatDistance: 0.7,
  /** Сколько камера должна быть неподвижна подряд, прежде чем контур станет зелёным.
   *  Короткие остановки во время движения зелёный не дают. */
  confirmMs: 500,
  /** Насколько нормаль может отклоняться от горизонтали, чтобы поверхность считалась вертикальной, ° */
  maxWallTilt: 15,
  /** Для съёмки данные камеры должны быть не старше этого, мс */
  captureMs: 250,
} as const;

/** Только попадание в границы реально обнаруженной плоскости. Оценочные плоскости и облако точек не подходят. */
const WALL_HIT_TYPES = new Set(["ExistingPlaneUsingExtent"]);

export const initialPlacement: PlacementState = {
  status: "initializing",
  distance: null,
  okSince: null,
  aim: null,
  wallYaw: null,
  seenAt: null,
  trackingIssue: null,
  everTracked: false,
  cameraStill: false,
};

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isFiniteVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n));

const RAD = Math.PI / 180;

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
  /** Направление взгляда камеры: для листовки перед камерой, когда стены нет */
  cameraForward?: Vec3 | null;
  hits: HitResult[] | null;
  trackingIssue?: TrackingIssue | null;
  /** Камера неподвижна (motion.ts). Без явного true размещение не разрешается */
  cameraStill?: boolean;
}

type Target = { aim: Vec3; wallYaw: number; distance: number | null };

/** Ближайшее попадание прицела в обнаруженную вертикальную стену на подходящем расстоянии. */
function wallTarget(cam: Vec3, f: FrameInput): Target | null {
  const R = PLACEMENT_RULES;
  if (!f.hits || !f.hasVerticalPlane) return null;
  let best: Target | null = null;
  for (const h of f.hits) {
    if (!WALL_HIT_TYPES.has(h.type) || !isFiniteVec(h.transform?.position) || !isFiniteVec(h.transform?.rotation)) continue;
    const yaw = wallYaw(h.transform.rotation, h.transform.position, cam);
    if (yaw === null) continue;
    const d = dist(cam, h.transform.position);
    if (d > R.maxDistance || d < R.minDistance) continue;
    if (!best || d < (best.distance ?? Infinity)) best = { aim: h.transform.position, wallYaw: yaw, distance: d };
  }
  return best;
}

/** Листовка перед камерой: на floatDistance по взгляду, лицом к камере. null — направление неизвестно. */
function floatTarget(cam: Vec3, forward: Vec3 | null | undefined, prevYaw: number | null): Target | null {
  if (!isFiniteVec(forward)) return null;
  const len = Math.hypot(forward[0], forward[1], forward[2]);
  if (len < 1e-6) return null;
  const k = PLACEMENT_RULES.floatDistance / len;
  const aim: Vec3 = [cam[0] + forward[0] * k, cam[1] + forward[1] * k, cam[2] + forward[2] * k];
  // Камера смотрит почти отвесно вверх или вниз — горизонтального направления нет, поворот прежний
  const flat = Math.hypot(forward[0], forward[2]) / len;
  const yaw = flat < 0.1 ? (prevYaw ?? 0) : Math.atan2(-forward[0], -forward[2]) / RAD;
  return { aim, wallYaw: yaw, distance: null };
}

/** Следующее состояние размещения по данным кадра. */
export function nextPlacement(prev: PlacementState, f: FrameInput): PlacementState {
  const R = PLACEMENT_RULES;
  const still = f.cameraStill === true;
  // Без нормального трекинга никакие измерения не считаются достоверными
  if (!f.trackingNormal) {
    return { ...prev, distance: null, okSince: null, aim: null, wallYaw: null, status: prev.everTracked ? "lost" : "initializing", trackingIssue: f.trackingIssue ?? null, cameraStill: false };
  }

  // Решение зависит только от неподвижности камеры: выдержка идёт, пока телефон неподвижен
  const okSince = still ? (prev.okSince ?? f.now) : null;
  const status: PlacementStatus = okSince !== null && f.now - okSince >= R.confirmMs ? "ready" : "confirming";
  const common = { status, okSince, trackingIssue: null, everTracked: true, cameraStill: still };

  const cam = f.cameraPosition;
  // Кадр без позы камеры: листовка остаётся на прежнем месте, свежих данных для съёмки нет
  if (!isFiniteVec(cam)) return { ...prev, ...common, distance: null };
  const target = wallTarget(cam, f) ?? floatTarget(cam, f.cameraForward, prev.wallYaw);
  if (!target) return { ...prev, ...common, distance: null };
  return { ...prev, ...common, ...target, seenAt: f.now };
}

const ISSUE_HINT: Record<TrackingIssue, MessageKey> = {
  motion: "ar.fast",
  features: "ar.plain",
  light: "ar.dark",
};

const STATUS_HINT: Record<Exclude<PlacementStatus, "lost">, MessageKey> = {
  initializing: "ar.starting",
  confirming: "ar.hold",
  ready: "ar.ready",
};

/** Понятная причина текущего цвета рамки (ключ словаря). */
export function placementHint(s: PlacementState): MessageKey {
  if (s.trackingIssue) return ISSUE_HINT[s.trackingIssue];
  return s.status === "lost" ? "ar.lost" : STATUS_HINT[s.status];
}

/** Съёмка разрешена только при подтверждённой неподвижности и свежих данных камеры. Стена не требуется. */
export function canCapture(s: PlacementState, now: number): boolean {
  return s.status === "ready" && s.cameraStill && s.aim !== null && s.seenAt !== null && now - s.seenAt <= PLACEMENT_RULES.captureMs;
}
