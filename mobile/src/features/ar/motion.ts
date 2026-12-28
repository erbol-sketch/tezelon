/**
 * Определение, движется ли телефон, по позе камеры из AR-трекинга (ARCore / ARKit).
 * Чистые функции без зависимостей от Viro — проверяются unit-тестами.
 *
 * Скорость считается за последнее окно (windowMs), а не по двум соседним кадрам:
 * - шум позы ARCore между соседними кадрами не превращается в «движение» (берутся концы окна);
 * - покачивание туда-обратно внутри окна не выглядит неподвижностью (путь через промежуточную точку).
 *
 * Пороги с гистерезисом: чтобы стать «неподвижным», скорость должна опуститься ниже still*,
 * а чтобы снова стать «движущимся» — подняться выше move*. Между порогами состояние сохраняется,
 * поэтому дрожание рук на границе порога не переключает цвет туда-обратно.
 *
 * Задержка подтверждения неподвижности (сколько надо простоять, чтобы стало зелёным) — в placement.ts.
 */
import type { Vec3 } from "./placement";

export interface CameraSample {
  /** мс */
  t: number;
  /** Положение камеры в мире, м */
  position: Vec3;
  /** Единичные векторы взгляда и «верха» камеры */
  forward: Vec3;
  up: Vec3;
}

export interface MotionState {
  /** Последние замеры камеры, от старых к новым (не старше historyMs) */
  samples: CameraSample[];
  /** Камера неподвижна (с учётом гистерезиса) */
  still: boolean;
  /** Скорость за окно: м/с и °/с; null — данных пока мало */
  linear: number | null;
  angular: number | null;
}

export const MOTION_RULES = {
  /** Окно, за которое считается скорость, мс */
  windowMs: 150,
  /** Короткий отрезок для мгновенной реакции на резкое движение (порог ×2), мс */
  burstMs: 50,
  /** Сколько истории хранить, мс */
  historyMs: 450,
  /** Перерыв в данных дольше этого — история сбрасывается, неподвижность нужно доказать заново */
  gapMs: 400,
  /** Ниже обоих порогов камера считается неподвижной: дрожание рук ≈ 0,5–2 см/с и 1–3 °/с */
  stillLinear: 0.03,
  stillAngular: 5,
  /** Выше любого из порогов камера снова считается движущейся */
  moveLinear: 0.06,
  moveAngular: 10,
} as const;

export const initialMotion: MotionState = { samples: [], still: false, linear: null, angular: null };

const DEG = 180 / Math.PI;
const isFiniteVec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n));
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Угол между двумя направлениями, ° (векторы нормализуются) */
function angleBetween(a: Vec3, b: Vec3): number {
  const la = Math.hypot(a[0], a[1], a[2]);
  const lb = Math.hypot(b[0], b[1], b[2]);
  if (la < 1e-9 || lb < 1e-9) return 0;
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
  return Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
}

/** Поворот камеры между замерами, °: наибольший из поворотов взгляда и «верха» (учитывает и крен). */
const turn = (a: CameraSample, b: CameraSample) => Math.max(angleBetween(a.forward, b.forward), angleBetween(a.up, b.up));

export function isValidSample(s: Partial<CameraSample> | null | undefined): s is CameraSample {
  return !!s && typeof s.t === "number" && Number.isFinite(s.t) && isFiniteVec(s.position) && isFiniteVec(s.forward) && isFiniteVec(s.up);
}

/** Следующее состояние по новому замеру камеры. */
export function nextMotion(prev: MotionState, s: CameraSample): MotionState {
  const R = MOTION_RULES;
  if (!isValidSample(s)) return prev;
  const last = prev.samples[prev.samples.length - 1];
  // Замер из прошлого (пришёл позже более свежего) не используется
  if (last && s.t <= last.t) return prev;
  // Долгий перерыв: прежние данные не описывают, что было между замерами
  if (last && s.t - last.t > R.gapMs) return { samples: [s], still: false, linear: null, angular: null };

  const samples = [...prev.samples.filter((p) => s.t - p.t <= R.historyMs), s];

  // Резкое начало движения видно уже по короткому последнему отрезку: красный — сразу, не дожидаясь окна
  const burst = speedSince(samples, R.burstMs);
  const jolt = burst !== null && (burst.linear > R.moveLinear * 2 || burst.angular > R.moveAngular * 2);

  const win = speedSince(samples, R.windowMs, true);
  if (!win) {
    // Окно ещё не набралось — неподвижность не доказана
    return jolt ? { samples, still: false, linear: burst.linear, angular: burst.angular } : { samples, still: false, linear: null, angular: null };
  }
  const { linear, angular } = win;
  const still = !jolt && (prev.still ? linear <= R.moveLinear && angular <= R.moveAngular : linear < R.stillLinear && angular < R.stillAngular);
  return { samples, still, linear, angular };
}

/**
 * Средняя скорость камеры от самого свежего замера, который старше последнего хотя бы на spanMs.
 * Берётся чистое смещение и поворот между концами отрезка: случайный шум позы ARCore от кадра к кадру
 * при этом не накапливается (сумма пути по кадрам при шуме 0,5 мм дала бы ложные ~4 см/с).
 * Для каждого промежуточного замера проверяется и отклонение от начала — покачивание «туда-обратно»
 * внутри окна (возврат в исходную точку) тоже считается движением.
 * full = false: если такого замера нет, берётся самый старый (при отрезке не короче 30 мс).
 */
function speedSince(samples: CameraSample[], spanMs: number, full = false): { linear: number; angular: number } | null {
  const s = samples[samples.length - 1];
  let start = -1;
  for (let i = samples.length - 2; i >= 0; i--) {
    if (s.t - samples[i].t >= spanMs) {
      start = i;
      break;
    }
  }
  if (start < 0) {
    if (full || samples.length < 2 || s.t - samples[0].t < 30) return null;
    start = 0;
  }
  const a = samples[start];
  const seconds = (s.t - a.t) / 1000;
  let linear = dist(a.position, s.position) / seconds;
  let angular = turn(a, s) / seconds;
  // Путь через одну промежуточную точку (всего два отрезка — шум почти не накапливается)
  for (let i = start + 1; i < samples.length - 1; i++) {
    const b = samples[i];
    linear = Math.max(linear, (dist(a.position, b.position) + dist(b.position, s.position)) / seconds);
    angular = Math.max(angular, (turn(a, b) + turn(b, s)) / seconds);
  }
  return { linear, angular };
}

/** Неподвижность действительна, только если последний замер свежий: без данных — считаем, что движется. */
export function isStill(m: MotionState, now: number): boolean {
  const last = m.samples[m.samples.length - 1];
  return m.still && !!last && now - last.t <= MOTION_RULES.gapMs;
}
