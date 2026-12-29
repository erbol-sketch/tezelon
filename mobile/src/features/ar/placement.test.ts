/**
 * Тесты логики AR-размещения (без устройства). Запуск: npm run test:unit
 * Node 24 выполняет TypeScript напрямую (type stripping).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canCapture, type FrameInput, initialPlacement, nextPlacement, PLACEMENT_RULES, placementHint, type PlacementState, type Vec3, wallYaw } from "./placement.ts";

const cam: [number, number, number] = [0, 0, 0];
const wallAt = (z: number) => [{ type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -z] as [number, number, number], rotation: [90, 0, 0] as [number, number, number] } }];
const C = PLACEMENT_RULES.confirmMs;
const F = PLACEMENT_RULES.floatDistance;
const near = (a: number | null | undefined, b: number, eps = 1e-6) => a != null && Math.abs(a - b) < eps;

/** Кадр по умолчанию: камера смотрит вперёд (−Z), стена в 60 см, телефон неподвижен */
const frame = (now: number, over: Partial<FrameInput> = {}): FrameInput => ({
  now,
  trackingNormal: true,
  hasVerticalPlane: true,
  cameraPosition: cam,
  cameraForward: [0, 0, -1],
  hits: wallAt(0.6),
  cameraStill: true,
  ...over,
});

const run = (frames: FrameInput[], start: PlacementState = initialPlacement) => frames.reduce(nextPlacement, start);
/** Кадры каждые 33 мс от from до to включительно */
const frames = (from: number, to: number, over: Partial<FrameInput> = {}) => {
  const out: FrameInput[] = [];
  for (let t = from; t <= to; t += 33) out.push(frame(t, over));
  return out;
};
const noWall = { hits: [], hasVerticalPlane: false };

test("телефон неподвижен: сначала подтверждение, через confirmMs — разрешено", () => {
  const a = run([frame(0)]);
  assert.equal(a.status, "confirming");
  assert.ok(near(a.distance, 0.6));
  assert.equal(run(frames(0, C - 5)).status, "confirming");
  const c = run(frames(0, C + 33));
  assert.equal(c.status, "ready");
  assert.equal(placementHint(c), "ar.ready");
  assert.equal(canCapture(c, C + 33 + 10), true);
});

test("до истечения выдержки зелёного нет (короткая остановка во время движения)", () => {
  const s = run([...frames(0, 1000, { cameraStill: false }), ...frames(1033, 1033 + C - 50)]);
  assert.equal(s.status, "confirming");
  assert.equal(canCapture(s, 1033 + C - 50), false);
});

// ───── Стена не требуется ─────

test("без стены: зелёный по неподвижности, листовка перед камерой лицом к ней", () => {
  const s = run(frames(0, 700, noWall));
  assert.equal(s.status, "ready");
  assert.equal(s.distance, null, "расстояние до стены не показывается");
  assert.deepEqual(s.aim?.map((v) => Math.round(v * 1000) / 1000), [0, 0, -F]);
  assert.ok(near(s.wallYaw, 0));
  assert.equal(canCapture(s, 700), true);
});

test("без стены, пока телефон движется, — красный и съёмка запрещена", () => {
  const s = run(frames(0, 3000, { ...noWall, cameraStill: false }));
  assert.equal(s.status, "confirming");
  assert.equal(placementHint(s), "ar.hold");
  assert.equal(canCapture(s, 3000), false);
});

test("подсказки о стене больше не показываются ни в одном состоянии", () => {
  const states = [
    run(frames(0, 700, noWall)),
    run(frames(0, 700, { ...noWall, cameraStill: false })),
    run(frames(0, 700, { hits: wallAt(3) })),
    run(frames(0, 700, { hits: wallAt(0.05) })),
    nextPlacement(initialPlacement, frame(0, { trackingNormal: false })),
  ];
  for (const s of states) assert.ok(["ar.ready", "ar.hold", "ar.starting", "ar.lost"].includes(placementHint(s)), placementHint(s));
});

test("листовка перед камерой следует направлению взгляда", () => {
  const s = nextPlacement(initialPlacement, frame(0, { ...noWall, cameraPosition: [1, 1.5, 2], cameraForward: [2, 0, 0] }));
  assert.deepEqual(s.aim?.map((v) => Math.round(v * 1000) / 1000), [1 + F, 1.5, 2]);
  // лицевая сторона (+Z листовки) смотрит обратно на камеру: −X
  assert.ok(near(s.wallYaw, -90));
});

test("камера смотрит отвесно — поворот листовки прежний", () => {
  const a = nextPlacement(initialPlacement, frame(0, { ...noWall, cameraForward: [1, 0, 0] }));
  const b = nextPlacement(a, frame(33, { ...noWall, cameraForward: [0, -1, 0] }));
  assert.ok(near(b.wallYaw, -90));
  assert.deepEqual(b.aim?.map((v) => Math.round(v * 1000) / 1000), [0, -F, 0]);
});

test("оценочные плоскости, облако точек, пол и наклонные поверхности не мешают размещению", () => {
  const hits = [
    { type: "FeaturePoint", transform: { position: [0, 0, -0.5] as Vec3, rotation: [0, 0, 0] as Vec3 } },
    { type: "EstimatedHorizontalPlane", transform: { position: [0, -1, -0.5] as Vec3, rotation: [0, 0, 0] as Vec3 } },
    { type: "ExistingPlaneUsingExtent", transform: { position: [0, -1, -0.5] as Vec3, rotation: [0, 0, 0] as Vec3 } },
    { type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -0.5] as Vec3, rotation: [60, 0, 0] as Vec3 } },
  ];
  const s = run(frames(0, 700, { hits }));
  assert.equal(s.status, "ready");
  assert.equal(s.distance, null, "это не стена — листовка перед камерой");
});

test("без обнаруженной вертикальной плоскости попадание не считается стеной, но размещать можно", () => {
  const s = run(frames(0, 700, { hasVerticalPlane: false }));
  assert.equal(s.status, "ready");
  assert.equal(s.distance, null);
});

test("стена найдена в пределах 1 м — листовка на стене", () => {
  const s = run(frames(0, 700, { hits: wallAt(1.0) }));
  assert.equal(s.status, "ready");
  assert.ok(near(s.distance, 1));
  assert.deepEqual(s.aim, [0, 0, -1]);
});

test("стена дальше 1 м или ближе 15 см не используется для позы, размещение не блокируется", () => {
  for (const z of [1.3, 0.1]) {
    const s = run(frames(0, 700, { hits: wallAt(z) }));
    assert.equal(s.status, "ready", `стена в ${z} м`);
    assert.equal(s.distance, null);
    assert.ok(near(s.aim?.[2], -F));
  }
});

test("потеря стены при неподвижном телефоне зелёный не гасит", () => {
  const ready = run(frames(0, 700));
  assert.equal(ready.status, "ready");
  const gone = nextPlacement(ready, frame(733, noWall));
  assert.equal(gone.status, "ready");
  assert.equal(gone.distance, null);
  assert.equal(canCapture(gone, 733), true);
});

test("выбирается ближайшая стена", () => {
  const hits = [...wallAt(0.9), ...wallAt(0.7)];
  const s = run([frame(0, { hits })]);
  assert.ok(near(s.distance, 0.7));
});

test("некорректные числа от трекинга игнорируются", () => {
  const hits = [{ type: "ExistingPlaneUsingExtent", transform: { position: [Number.NaN, 0, -0.5] as Vec3, rotation: [90, 0, 0] as Vec3 } }];
  const s = run([frame(0, { hits })]);
  assert.equal(s.distance, null);
  assert.ok(s.aim?.every(Number.isFinite));
  // без направления камеры листовка остаётся на прежнем месте, свежих данных для съёмки нет
  const ready = run(frames(0, 700, noWall));
  const blind = nextPlacement(ready, frame(733, { ...noWall, cameraForward: [Number.NaN, 0, 0] }));
  assert.deepEqual(blind.aim, ready.aim);
  assert.equal(blind.seenAt, ready.seenAt);
});

// ───── Трекинг ─────

test("потеря трекинга сразу делает контур красным и сбрасывает подтверждение", () => {
  const ready = run(frames(0, 700));
  assert.equal(ready.status, "ready");
  const lost = nextPlacement(ready, frame(720, { trackingNormal: false }));
  assert.equal(lost.status, "lost");
  assert.equal(lost.cameraStill, false);
  assert.equal(canCapture(lost, 720), false);
  // восстановление: снова нужно подтверждение
  const back = nextPlacement(lost, frame(800));
  assert.equal(back.status, "confirming");
});

test("до первого трекинга — состояние запуска, а не «потеря»", () => {
  const s = nextPlacement(initialPlacement, frame(0, { trackingNormal: false }));
  assert.equal(s.status, "initializing");
});

test("подсказка называет причину плохого трекинга", () => {
  const lost = nextPlacement(run(frames(0, 700)), frame(733, { trackingNormal: false, trackingIssue: "light" }));
  assert.equal(placementHint(lost), "ar.dark");
  assert.equal(nextPlacement(lost, frame(766)).trackingIssue, null);
  // причина известна уже при запуске, до первого нормального трекинга
  assert.equal(placementHint(nextPlacement(initialPlacement, frame(0, { trackingNormal: false, trackingIssue: "motion" }))), "ar.fast");
});

// ───── Движение и неподвижность камеры ─────

test("пока телефон движется, размещение заблокировано (красный), сколько бы ни длилось", () => {
  const s = run(frames(0, 5000, { cameraStill: false }));
  assert.equal(s.status, "confirming");
  assert.equal(s.cameraStill, false);
  assert.equal(placementHint(s), "ar.hold");
  assert.equal(canCapture(s, 5000), false);
});

test("без сведений о неподвижности размещение не разрешается", () => {
  const s = run(frames(0, 2000, { cameraStill: undefined }));
  assert.equal(s.status, "confirming");
  assert.equal(canCapture(s, 2000), false);
});

test("переход красный → зелёный → красный → зелёный", () => {
  let s = run(frames(0, 300, { cameraStill: false }));
  assert.equal(s.status, "confirming");
  // остановили телефон
  s = run(frames(333, 333 + C + 66), s);
  assert.equal(s.status, "ready");
  assert.equal(canCapture(s, 333 + C + 66), true);
  // снова повели — красный в первом же кадре
  const t1 = 333 + C + 99;
  s = nextPlacement(s, frame(t1, { cameraStill: false }));
  assert.equal(s.status, "confirming");
  assert.equal(s.okSince, null);
  assert.equal(canCapture(s, t1), false);
  // снова остановили: зелёный только после полной выдержки
  s = run(frames(t1 + 33, t1 + 33 + C - 40), s);
  assert.equal(s.status, "confirming");
  s = run(frames(t1 + 33 + C - 7, t1 + 33 + C + 60), s);
  assert.equal(s.status, "ready");
});

test("canCapture проверяет неподвижность, наличие листовки и свежесть данных камеры", () => {
  const ready = run(frames(0, 700));
  assert.equal(canCapture(ready, 700), true);
  assert.equal(canCapture({ ...ready, cameraStill: false }, 700), false);
  assert.equal(canCapture({ ...ready, aim: null }, 700), false);
  assert.equal(canCapture(ready, 700 + PLACEMENT_RULES.captureMs + 1), false, "данные камеры устарели");
  // кадр без позы камеры не продлевает свежесть
  const blind = nextPlacement(ready, frame(800, { cameraPosition: null, hits: null }));
  assert.equal(canCapture(blind, 700 + PLACEMENT_RULES.captureMs + 1), false);
});

test("кадр без данных после долгой тишины (камера уже не неподвижна) сразу гасит зелёный", () => {
  const s = nextPlacement(run(frames(0, 700)), frame(60_000, { hits: null, cameraPosition: null, cameraStill: false }));
  assert.equal(s.status, "confirming");
  assert.equal(canCapture(s, 60_000), false);
});

test("дрожание прицела при неподвижном телефоне не гасит зелёный", () => {
  const aim = (x: number) => [{ type: "ExistingPlaneUsingExtent", transform: { position: [x, 0, -0.6] as Vec3, rotation: [90, 0, 0] as Vec3 } }];
  let s = run(frames(0, 700));
  assert.equal(s.status, "ready");
  for (let i = 1; i <= 30; i++) {
    s = nextPlacement(s, frame(700 + i * 33, { hits: i % 3 ? aim(i % 2 ? 0.01 : -0.01) : [] }));
    assert.equal(s.status, "ready");
  }
});

// ───── Ориентация стены ─────

const RAD = Math.PI / 180;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => v.map((n) => n / Math.hypot(...v)) as Vec3;

/** Матрица поворота → углы Эйлера так же, как VROQuaternion::toEuler (R = Rz · Ry · Rx), включая вырожденный случай ±90°. */
const viroEuler = (X: Vec3, Y: Vec3, Z: Vec3): Vec3 => {
  const sinY = Math.max(-1, Math.min(1, -X[2]));
  if (Math.abs(sinY) > 1 - 1e-6) return [0, (Math.sign(sinY) * 90), Math.atan2(-Y[0], Y[1]) / RAD];
  return [Math.atan2(Y[2], Z[2]) / RAD, Math.asin(sinY) / RAD, Math.atan2(X[1], X[0]) / RAD];
};

/** Поза hit-test по документации ARCore: Y — нормаль, X ⟂ лучу и параллельна стене, Z направлена к камере. */
const arcoreRotation = (normal: Vec3, ray: Vec3): Vec3 => {
  let X = unit(cross(normal, ray));
  let Z = cross(X, normal);
  if (dot(Z, ray) > 0) {
    X = X.map((v) => -v) as Vec3;
    Z = Z.map((v) => -v) as Vec3;
  }
  return viroEuler(X, normal, Z);
};

test("направление стены определяется при любом наклоне телефона", () => {
  for (let wall = -180; wall < 180; wall += 15) {
    const normal: Vec3 = [Math.sin(wall * RAD), 0, Math.cos(wall * RAD)];
    for (const side of [-35, -5, 3, 20]) {
      for (const tilt of [-40, -5, -1, 2, 30]) {
        const a = (wall + 180 + side) * RAD;
        const ray: Vec3 = [Math.sin(a) * Math.cos(tilt * RAD), Math.sin(tilt * RAD), Math.cos(a) * Math.cos(tilt * RAD)];
        const hit = ray.map((v) => v * 0.6) as Vec3;
        const yaw = wallYaw(arcoreRotation(normal, ray), hit, cam);
        assert.ok(yaw !== null, `стена ${wall}°, вбок ${side}°, наклон ${tilt}°`);
        const error = Math.abs(((((yaw - wall) % 360) + 540) % 360) - 180);
        assert.ok(error < 0.01, `стена ${wall}°, вбок ${side}°, наклон ${tilt}°: получено ${yaw}°`);
      }
    }
  }
});

test("направление всегда считается от стены к камере, даже если нормаль направлена в стену", () => {
  assert.ok(Math.abs(wallYaw([90, 0, 0], [0, 0, -0.6], cam) ?? 99) < 1e-6);
  assert.ok(Math.abs(wallYaw([-90, 0, 0], [0, 0, -0.6], cam) ?? 99) < 1e-6);
});

test("пол, потолок и наклонная поверхность не считаются стеной", () => {
  for (const rotation of [[0, 0, 0], [180, 0, 0], [60, 0, 0]] as Vec3[]) assert.equal(wallYaw(rotation, [0, 0, -0.5], cam), null);
});

test("листовка на боковой стене повёрнута к камере", () => {
  const side = [{ type: "ExistingPlaneUsingExtent", transform: { position: [0.5, 0, 0] as Vec3, rotation: viroEuler([0, 0, 1], [-1, 0, 0], [0, -1, 0]) } }];
  const s = nextPlacement(initialPlacement, frame(0, { hits: side, cameraForward: [1, 0, 0] }));
  assert.ok(near(s.distance, 0.5));
  assert.ok(near(s.wallYaw, -90, 1e-3));
});
