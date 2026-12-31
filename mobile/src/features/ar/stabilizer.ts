/**
 * Стабилизация позы листовки на стене. Чистые функции без зависимостей от Viro — проверяются unit-тестами.
 *
 * Почему листовка больше не прикреплена к камере (ViroARCamera):
 * Viro передаёт позу узлов в поток рендеринга с отправкой «на следующий кадр» (см. VRONode.h, *Atomic setters),
 * поэтому узел-ребёнок камеры рисуется с позой прошлого кадра. При движении телефона это видно как отставание
 * и дёргание (кадры ARCore приходят неравномерно). Узел, закреплённый в координатах мира, рисуется рендером
 * с позой камеры текущего кадра — он неподвижен относительно стены без всякой задержки.
 * Из JS приходит только новая цель (точка прицела на стене), и её мы сглаживаем.
 *
 * Сглаживание — фильтр One-Euro (Casiez и др., 2012): частота среза растёт со скоростью цели.
 * - Телефон почти неподвижен → срез низкий → дрожание hit-test подавлено, листовка стоит как приклеенная.
 * - Телефон ведут вдоль стены → срез высокий → листовка почти не отстаёт от прицела.
 * Так достигается баланс плавности и отзывчивости вместо одного большого сглаживания.
 *
 * Защита от скачков: цель, резко ушедшая далеко (другая поверхность, ошибка hit-test), принимается,
 * только если держится согласованно jumpConfirmMs, и тогда листовка переносится сразу (без «пролёта» сквозь
 * угол или воздух). Обычное движение прицела по стене — плавно, через фильтр.
 */
import type { Vec3 } from "./placement";

export interface FlyerPose {
  position: Vec3;
  /** Поворот вокруг вертикали, °: листовка всегда вертикальна, лицевая сторона смотрит от стены на камеру */
  yaw: number;
}

export interface StabilizerState {
  pose: FlyerPose | null;
  /** Оценка скорости цели, м/с (сглаженная — для частоты среза) */
  speed: number;
  /** Скорость поворота цели, °/с (сглаженная) */
  turnRate: number;
  /** Предыдущая принятая цель (для оценки скорости) */
  lastTarget: FlyerPose | null;
  lastT: number | null;
  /** Кандидат на скачок: где и с какого времени держится */
  jump: { pose: FlyerPose; since: number } | null;
}

export const STABILIZER_RULES = {
  /** Листовка чуть перед стеной: не мерцает с ней (z-fighting) и не проваливается при уточнении глубины, м */
  wallOffset: 0.006,
  /** One-Euro для положения: минимальный срез, Гц; рост среза на каждый м/с */
  minCutoff: 1.2,
  beta: 8,
  /** One-Euro для поворота: Гц; рост на каждый °/с */
  yawMinCutoff: 0.8,
  yawBeta: 0.04,
  /** Срез для оценки скорости, Гц */
  dCutoff: 1.5,
  /** Скачок цели дальше этого за один кадр — подозрительный, м */
  jumpDistance: 0.2,
  /** …или поворот больше этого (другая стена), ° */
  jumpAngle: 20,
  /** Подозрительная цель принимается, если держится согласованно столько, мс */
  jumpConfirmMs: 150,
  /** Согласованность кандидата: соседние замеры не дальше, м / ° */
  jumpTolerance: 0.06,
  jumpToleranceAngle: 8,
  /** Меньшие изменения в узел не отправляем: экономия моста JS → native */
  epsilonPosition: 0.0005,
  epsilonYaw: 0.1,
  /** Минимальный шаг времени: события JS могут приходить пачкой с почти одинаковым временем, мс */
  minDtMs: 8,
} as const;

export const initialStabilizer: StabilizerState = { pose: null, speed: 0, turnRate: 0, lastTarget: null, lastT: null, jump: null };

const RAD = Math.PI / 180;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Разница углов в диапазоне −180…180° */
export const angleDiff = (to: number, from: number) => ((((to - from) % 360) + 540) % 360) - 180;
const normYaw = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** Коэффициент экспоненциального сглаживания для частоты среза (Гц) и шага dt (с) */
const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

/** Нормаль стены к камере по направлению листовки */
export const wallNormal = (yaw: number): Vec3 => [Math.sin(yaw * RAD), 0, Math.cos(yaw * RAD)];

/** Цель для листовки: точка попадания на стене, вынесенная по нормали к камере на wallOffset. */
export function flyerTarget(hit: Vec3, yaw: number): FlyerPose {
  const n = wallNormal(yaw);
  const o = STABILIZER_RULES.wallOffset;
  return { position: [hit[0] + n[0] * o, hit[1] + n[1] * o, hit[2] + n[2] * o], yaw: normYaw(yaw) };
}

const snap = (target: FlyerPose, t: number): StabilizerState => ({ pose: target, speed: 0, turnRate: 0, lastTarget: target, lastT: t, jump: null });

/** Следующая поза листовки по новой цели. */
export function nextStabilizer(prev: StabilizerState, target: FlyerPose, t: number): StabilizerState {
  const R = STABILIZER_RULES;
  if (!target.position.every(Number.isFinite) || !Number.isFinite(target.yaw)) return prev;
  if (!prev.pose || !prev.lastTarget || prev.lastT === null) return snap(target, t);
  if (t < prev.lastT) return prev;

  // Резкий скачок цели: ждём подтверждения, листовка тем временем стоит на месте
  const far = dist(target.position, prev.pose.position) > R.jumpDistance;
  const turned = Math.abs(angleDiff(target.yaw, prev.pose.yaw)) > R.jumpAngle;
  if (far || turned) {
    const j = prev.jump;
    const consistent = j !== null && dist(j.pose.position, target.position) <= R.jumpTolerance && Math.abs(angleDiff(target.yaw, j.pose.yaw)) <= R.jumpToleranceAngle;
    if (!consistent) return { ...prev, jump: { pose: target, since: t } };
    if (t - j.since < R.jumpConfirmMs) return { ...prev, jump: { pose: target, since: j.since } };
    // Подтверждено: переносим сразу. Плавный «пролёт» на другую стену прошёл бы сквозь угол,
    // а на дальний участок — через воздух; скорость по такому скачку для фильтра тоже не годится
    return snap(target, t);
  }

  const dt = Math.max(R.minDtMs, t - prev.lastT) / 1000;

  // Скорость цели (сглаженная), от неё — частота среза
  const rawSpeed = dist(target.position, prev.lastTarget.position) / dt;
  const speed = prev.speed + alpha(R.dCutoff, dt) * (rawSpeed - prev.speed);
  const cutoff = R.minCutoff + R.beta * speed;
  const a = alpha(cutoff, dt);
  const p = prev.pose.position;
  const q = target.position;
  const position: Vec3 = [p[0] + a * (q[0] - p[0]), p[1] + a * (q[1] - p[1]), p[2] + a * (q[2] - p[2])];

  const rawTurn = Math.abs(angleDiff(target.yaw, prev.lastTarget.yaw)) / dt;
  const turnRate = prev.turnRate + alpha(R.dCutoff, dt) * (rawTurn - prev.turnRate);
  const ay = alpha(R.yawMinCutoff + R.yawBeta * turnRate, dt);
  const yaw = normYaw(prev.pose.yaw + ay * angleDiff(target.yaw, prev.pose.yaw));

  return { pose: { position, yaw }, speed, turnRate, lastTarget: target, lastT: t, jump: null };
}

/** Стоит ли отправлять новую позу в сцену (изменение заметно). */
export function poseChanged(a: FlyerPose | null, b: FlyerPose | null): boolean {
  if (!a || !b) return a !== b;
  return dist(a.position, b.position) >= STABILIZER_RULES.epsilonPosition || Math.abs(angleDiff(a.yaw, b.yaw)) >= STABILIZER_RULES.epsilonYaw;
}
