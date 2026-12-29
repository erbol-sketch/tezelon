/**
 * Тесты определения движения / неподвижности камеры. Запуск: npm run test:unit
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CameraSample, initialMotion, isStill, MOTION_RULES, type MotionState, nextMotion } from "./motion.ts";
import { canCapture, type FrameInput, initialPlacement, nextPlacement, PLACEMENT_RULES, type PlacementState, type Vec3 } from "./placement.ts";

const RAD = Math.PI / 180;
/** Камера в точке p, повёрнутая на yaw° вокруг вертикали и pitch° вверх; roll° — крен */
const sample = (t: number, p: Vec3 = [0, 0, 0], yaw = 0, pitch = 0, roll = 0): CameraSample => {
  const y = yaw * RAD;
  const x = pitch * RAD;
  const forward: Vec3 = [-Math.sin(y) * Math.cos(x), Math.sin(x), -Math.cos(y) * Math.cos(x)];
  const r = roll * RAD;
  const up: Vec3 = [Math.sin(r) * Math.cos(y), Math.cos(r), -Math.sin(r) * Math.sin(y)];
  return { t, position: p, forward, up };
};

/** Детерминированный «шум»: дрожание рук / трекинга */
const noise = (i: number, amp: number) => amp * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);

const feed = (samples: CameraSample[], start: MotionState = initialMotion) => samples.reduce(nextMotion, start);

/**
 * Телефон «неподвижно» в руке, кадры каждые 33 мс:
 * шум позы трекинга ±0,5 мм / ±0,05° от кадра к кадру + медленное покачивание руки 3 мм / 0,6° (~0,7 Гц).
 */
const holding = (from: number, to: number, base: Vec3 = [0, 0, 0]) => {
  const out: CameraSample[] = [];
  for (let t = from, i = 0; t <= to; t += 33, i++) {
    const sway = Math.sin((t / 1000) * 2 * Math.PI * 0.7);
    out.push(
      sample(
        t,
        [base[0] + noise(i, 0.0005) + 0.003 * sway, base[1] + noise(i + 7, 0.0005), base[2] + noise(i + 13, 0.0005)],
        noise(i + 3, 0.05) + 0.6 * sway,
        noise(i + 5, 0.05),
      ),
    );
  }
  return out;
};

/** Ведение телефона: speed м/с вдоль X */
const sliding = (from: number, to: number, speed: number, x0 = 0) => {
  const out: CameraSample[] = [];
  for (let t = from; t <= to; t += 33) out.push(sample(t, [x0 + (speed * (t - from)) / 1000, 0, 0]));
  return out;
};

/** Поворот телефона: rate °/с */
const turning = (from: number, to: number, rate: number) => {
  const out: CameraSample[] = [];
  for (let t = from; t <= to; t += 33) out.push(sample(t, [0, 0, 0], (rate * (t - from)) / 1000));
  return out;
};

test("в начале неподвижность не доказана", () => {
  assert.equal(isStill(initialMotion, 0), false);
  const m = feed([sample(0)]);
  assert.equal(isStill(m, 0), false);
});

test("телефон держат ровно (с дрожанием рук) — неподвижен", () => {
  const m = feed(holding(0, 600));
  assert.equal(isStill(m, 600), true);
  assert.ok((m.linear ?? 1) < MOTION_RULES.stillLinear);
  assert.ok((m.angular ?? 99) < MOTION_RULES.stillAngular);
});

test("перемещение телефона — движется", () => {
  const m = feed(sliding(0, 600, 0.2));
  assert.equal(isStill(m, 600), false);
});

test("поворот телефона на месте — движется", () => {
  const m = feed(turning(0, 600, 30));
  assert.equal(isStill(m, 600), false);
});

test("крен телефона (поворот вокруг оси взгляда) — тоже движение", () => {
  const out: CameraSample[] = [];
  for (let t = 0; t <= 600; t += 33) out.push(sample(t, [0, 0, 0], 0, 0, (40 * t) / 1000));
  assert.equal(isStill(feed(out), 600), false);
});

test("начало движения после неподвижности — красный почти сразу", () => {
  let m = feed(holding(0, 600));
  assert.equal(isStill(m, 600), true);
  // резкий рывок: 0,4 м/с
  let t = 633;
  let first: number | null = null;
  for (let x = 0; t <= 900; t += 33, x += 0.4 * 0.033) {
    m = nextMotion(m, sample(t, [x, 0, 0]));
    if (first === null && !isStill(m, t)) first = t;
  }
  assert.ok(first !== null && first - 633 <= 66, `обнаружено через ${first === null ? "∞" : first - 633} мс`);
});

test("медленное, но реальное движение тоже распознаётся (за окно)", () => {
  let m = feed(holding(0, 600));
  m = feed(sliding(633, 1000, 0.08), m);
  assert.equal(isStill(m, 1000), false);
});

test("покачивание туда-обратно (3 Гц, ±2 см) не выглядит неподвижностью", () => {
  let m = initialMotion;
  let still = 0;
  let total = 0;
  for (let t = 0; t <= 3000; t += 33) {
    m = nextMotion(m, sample(t, [0.02 * Math.sin((t / 1000) * 2 * Math.PI * 3), 0, 0]));
    if (t > 300) {
      total++;
      if (isStill(m, t)) still++;
    }
  }
  assert.equal(still, 0, `неподвижным посчитано ${still} из ${total} кадров`);
});

test("гистерезис: скорость между порогами не переключает состояние", () => {
  const between = (MOTION_RULES.stillLinear + MOTION_RULES.moveLinear) / 2;
  // из неподвижности — остаётся неподвижным
  let m = feed(holding(0, 600));
  m = feed(sliding(633, 1200, between), m);
  assert.equal(isStill(m, 1200), true);
  // из движения — остаётся движущимся
  let n = feed(sliding(0, 600, 0.3));
  n = feed(sliding(633, 1200, between, 0.18), n);
  assert.equal(isStill(n, 1200), false);
});

test("после остановки снова неподвижен", () => {
  let m = feed(sliding(0, 600, 0.3));
  assert.equal(isStill(m, 600), false);
  m = feed(holding(633, 1200, [0.18, 0, 0]), m);
  assert.equal(isStill(m, 1200), true);
});

test("перерыв в данных: неподвижность устаревает и доказывается заново", () => {
  const m = feed(holding(0, 600));
  const last = m.samples[m.samples.length - 1].t;
  assert.equal(isStill(m, last + MOTION_RULES.gapMs - 1), true);
  assert.equal(isStill(m, last + MOTION_RULES.gapMs + 50), false);
  const after = nextMotion(m, sample(last + MOTION_RULES.gapMs + 100));
  assert.equal(isStill(after, last + MOTION_RULES.gapMs + 100), false);
  assert.equal(after.samples.length, 1);
});

test("редкие замеры (пока Viro молчит, запросы ~каждые 100 мс) тоже дают неподвижность", () => {
  const out: CameraSample[] = [];
  for (let t = 0, i = 0; t <= 800; t += 100, i++) out.push(sample(t, [noise(i, 0.001), 0, 0], noise(i + 2, 0.1)));
  assert.equal(isStill(feed(out), 800), true);
});

test("некорректные и устаревшие замеры игнорируются", () => {
  const m = feed(holding(0, 600));
  const bad = nextMotion(m, { t: 633, position: [Number.NaN, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] });
  assert.equal(bad, m);
  const old = nextMotion(m, sample(100, [5, 5, 5]));
  assert.equal(old, m);
});

// ───── Вместе с placement.ts: как это работает в сцене ─────

const wall = [{ type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -0.6] as Vec3, rotation: [90, 0, 0] as Vec3 } }];

/** Сцена: замер камеры → неподвижность → решение о размещении (как applyHits в WallScene) */
const scene = (samples: CameraSample[], over: Partial<FrameInput> = {}, start = { m: initialMotion, p: initialPlacement as PlacementState }) =>
  samples.reduce(({ m, p }, s) => {
    const m2 = nextMotion(m, s);
    const p2 = nextPlacement(p, { now: s.t, trackingNormal: true, hasVerticalPlane: true, cameraPosition: s.position, cameraForward: s.forward, hits: wall, cameraStill: isStill(m2, s.t), ...over });
    return { m: m2, p: p2 };
  }, start);

test("сцена: пока телефон ведут — красный и кнопка заблокирована; остановили — зелёный после выдержки", () => {
  let s = scene(sliding(0, 1500, 0.15));
  assert.equal(s.p.status, "confirming");
  assert.equal(canCapture(s.p, 1500), false);
  s = scene(holding(1533, 1533 + PLACEMENT_RULES.confirmMs, [0.225, 0, 0]), {}, s);
  assert.equal(s.p.status, "confirming", "выдержка ещё не прошла (неподвижность сначала нужно обнаружить)");
  s = scene(holding(1533 + PLACEMENT_RULES.confirmMs + 33, 2600, [0.225, 0, 0]), {}, s);
  assert.equal(s.p.status, "ready");
  assert.equal(canCapture(s.p, 2600), true);
  // снова повели — блокировка почти сразу
  let t = 2633;
  let x = 0.225;
  let blockedAt: number | null = null;
  for (; t <= 2900; t += 33, x += 0.3 * 0.033) {
    s = scene([sample(t, [x, 0, 0])], {}, s);
    if (blockedAt === null && !canCapture(s.p, t)) blockedAt = t;
  }
  assert.ok(blockedAt !== null && blockedAt - 2633 <= 66);
  assert.equal(s.p.status, "confirming");
});

test("сцена: короткие остановки во время движения зелёный не дают", () => {
  let s = { m: initialMotion, p: initialPlacement as PlacementState };
  let x = 0;
  for (let cycle = 0; cycle < 6; cycle++) {
    const t0 = cycle * 600;
    s = scene(sliding(t0, t0 + 300, 0.2, x), {}, s);
    x += 0.06;
    s = scene(holding(t0 + 333, t0 + 566, [x, 0, 0]), {}, s);
    assert.notEqual(s.p.status, "ready", `цикл ${cycle}`);
  }
});

test("сцена: стены нет — размещение решает только неподвижность", () => {
  let s = scene(sliding(0, 1000, 0.15), { hits: [], hasVerticalPlane: false });
  assert.equal(s.p.status, "confirming");
  assert.equal(canCapture(s.p, 1000), false);
  s = scene(holding(1033, 2200, [0.15, 0, 0]), { hits: [], hasVerticalPlane: false }, s);
  assert.equal(s.p.status, "ready");
  assert.equal(s.p.distance, null);
  assert.equal(canCapture(s.p, 2200), true);
});

test("сцена: телефон неподвижен, стена пропала — зелёный сохраняется", () => {
  let s = scene(holding(0, 1000));
  assert.equal(s.p.status, "ready");
  s = scene(holding(1033, 2000), { hits: [] }, s);
  assert.equal(s.p.status, "ready");
  assert.equal(canCapture(s.p, 2000), true);
});
