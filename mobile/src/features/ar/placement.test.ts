/**
 * Тесты логики AR-размещения (без устройства). Запуск: npm run test:unit
 * Node 24 выполняет TypeScript напрямую (type stripping).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canCapture, type FrameInput, initialPlacement, nextPlacement, PLACEMENT_RULES, placementHint, type PlacementState, type Vec3, wallYaw } from "./placement.ts";

const cam: [number, number, number] = [0, 0, 0];
const wallAt = (z: number) => [{ type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -z] as [number, number, number], rotation: [90, 0, 0] as [number, number, number] } }];

const frame = (now: number, over: Partial<FrameInput> = {}): FrameInput => ({
  now,
  trackingNormal: true,
  hasVerticalPlane: true,
  cameraPosition: cam,
  hits: wallAt(0.6),
  ...over,
});

const run = (frames: FrameInput[], start: PlacementState = initialPlacement) => frames.reduce(nextPlacement, start);

test("стена в 60 см: сначала подтверждение, через 400 мс — разрешено", () => {
  const a = run([frame(0)]);
  assert.equal(a.status, "confirming");
  assert.ok(Math.abs((a.distance ?? 0) - 0.6) < 1e-9);
  const b = run([frame(0), frame(200), frame(PLACEMENT_RULES.confirmMs)]);
  assert.equal(b.status, "ready");
  assert.equal(canCapture(b, PLACEMENT_RULES.confirmMs + 10), true);
});

test("дальше 1 метра — «Подойдите ближе», съёмка запрещена", () => {
  const s = run([frame(0, { hits: wallAt(1.3) }), frame(1000, { hits: wallAt(1.3) })]);
  assert.equal(s.status, "tooFar");
  assert.equal(canCapture(s, 1000), false);
});

test("ровно 1 метр допустим", () => {
  const s = run([frame(0, { hits: wallAt(1.0) }), frame(500, { hits: wallAt(1.0) })]);
  assert.equal(s.status, "ready");
});

test("потеря трекинга сразу делает контур красным и сбрасывает подтверждение", () => {
  const ready = run([frame(0), frame(500)]);
  assert.equal(ready.status, "ready");
  const lost = nextPlacement(ready, frame(520, { trackingNormal: false }));
  assert.equal(lost.status, "lost");
  assert.equal(canCapture(lost, 520), false);
  // восстановление: снова нужно подтверждение
  const back = nextPlacement(lost, frame(600));
  assert.equal(back.status, "confirming");
});

test("до первого трекинга — состояние запуска, а не «потеря»", () => {
  const s = nextPlacement(initialPlacement, frame(0, { trackingNormal: false }));
  assert.equal(s.status, "initializing");
});

test("оценочные плоскости и облако точек не считаются стеной", () => {
  const hits = [
    { type: "FeaturePoint", transform: { position: [0, 0, -0.5] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
    { type: "EstimatedHorizontalPlane", transform: { position: [0, -1, -0.5] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } },
  ];
  const s = run([frame(0, { hits }), frame(1000, { hits })]);
  assert.equal(s.status, "scanning");
  assert.equal(placementHint(s), "ar.scanning");
  assert.equal(canCapture(s, 1000), false);
});

test("без обнаруженной вертикальной плоскости размещение невозможно", () => {
  const s = run([frame(0, { hasVerticalPlane: false }), frame(1000, { hasVerticalPlane: false })]);
  assert.equal(s.status, "scanning");
  assert.equal(canCapture(s, 1000), false);
});

test("короткий пропуск hit-test не сбрасывает стену, долгий — сбрасывает", () => {
  const ready = run([frame(0), frame(500)]);
  const gap = nextPlacement(ready, frame(600, { hits: [] }));
  assert.equal(gap.status, "ready");
  // но для съёмки нужен свежий hit-test
  assert.equal(canCapture(gap, 610), false);
  const gone = nextPlacement(gap, frame(500 + PLACEMENT_RULES.hitGraceMs + 50, { hits: [] }));
  assert.equal(gone.status, "searching");
});

test("некорректные числа от трекинга игнорируются", () => {
  const hits = [{ type: "ExistingPlaneUsingExtent", transform: { position: [Number.NaN, 0, -0.5] as [number, number, number], rotation: [90, 0, 0] as [number, number, number] } }];
  assert.equal(run([frame(0, { hits })]).status, "searching");
});

test("выбирается ближайшая стена", () => {
  const hits = [...wallAt(2), ...wallAt(0.7)];
  const s = run([frame(0, { hits })]);
  assert.ok(Math.abs((s.distance ?? 0) - 0.7) < 1e-9);
});

// ───── Ориентация стены, промахи, подтверждение ─────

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
  for (const rotation of [[0, 0, 0], [180, 0, 0], [60, 0, 0]] as Vec3[]) {
    const hits = [{ type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -0.5] as Vec3, rotation } }];
    assert.equal(run([frame(0, { hits }), frame(1000, { hits })]).status, "unsuitable");
  }
});

const aim = (x: number, z = 0.6, y = 0) => [{ type: "ExistingPlaneUsingExtent", transform: { position: [x, y, -z] as Vec3, rotation: [90, 0, 0] as Vec3 } }];
const locked = () => run([frame(0), frame(200), frame(400)]);

test("после подтверждения дрожание прицела и плавное движение вдоль стены не гасят зелёную рамку", () => {
  let s = locked();
  assert.equal(s.status, "ready");
  for (let i = 1; i <= 30; i++) {
    s = nextPlacement(s, frame(400 + i * 33, { hits: aim(i * 0.02 + (i % 2 ? 0.04 : -0.04)) }));
    assert.equal(s.status, "ready");
  }
  assert.equal(canCapture(s, 400 + 30 * 33), true);
});

test("другая стена требует нового подтверждения", () => {
  const side = [{ type: "ExistingPlaneUsingExtent", transform: { position: [0.1, 0, -0.5] as Vec3, rotation: viroEuler([0, 0, 1], [-1, 0, 0], [0, -1, 0]) } }];
  const s = nextPlacement(locked(), frame(433, { hits: side }));
  assert.equal(s.status, "confirming");
  assert.equal(canCapture(s, 433), false);
});

test("пока камера ведётся вдоль стены, размещение не подтверждается", () => {
  let s = initialPlacement;
  for (let i = 0; i <= 40; i++) s = nextPlacement(s, frame(i * 33, { hits: aim(i * 0.02 - 0.4) }));
  assert.equal(s.status, "confirming");
});

test("промахи запрещают съёмку, возврат прицела требует нового подтверждения", () => {
  let s = locked();
  for (let t = 500; t <= 2400; t += 100) s = nextPlacement(s, frame(t, { hits: [] }));
  assert.equal(s.status, "searching");
  assert.equal(s.distance, null);
  assert.equal(placementHint(s), "ar.noWall");
  assert.equal(canCapture(s, 2400), false);
  s = nextPlacement(s, frame(2500));
  assert.equal(s.status, "confirming");
  assert.equal(run([frame(2950)], s).status, "ready");
});

test("один промах после долгой тишины сразу гасит зелёную рамку", () => {
  const s = nextPlacement(locked(), frame(60_000, { hits: null, cameraPosition: null }));
  assert.equal(s.status, "searching");
});

test("подтверждение не обходит предел 1 метр", () => {
  const far = nextPlacement(locked(), frame(433, { hits: wallAt(1.001) }));
  assert.equal(far.status, "tooFar");
  assert.equal(canCapture(far, 433), false);
  // возврат в пределы метра — только через новое подтверждение
  assert.equal(nextPlacement(far, frame(466, { hits: wallAt(0.99) })).status, "confirming");
});

test("слишком близко — отдельная причина", () => {
  const s = run([frame(0, { hits: wallAt(0.1) }), frame(1000, { hits: wallAt(0.1) })]);
  assert.equal(s.status, "tooClose");
  assert.equal(placementHint(s), "ar.tooClose");
});

test("подсказка называет причину плохого трекинга", () => {
  const lost = nextPlacement(locked(), frame(500, { trackingNormal: false, trackingIssue: "light" }));
  assert.equal(placementHint(lost), "ar.dark");
  assert.equal(nextPlacement(lost, frame(533)).trackingIssue, null);
  // причина известна уже при запуске, до первого нормального трекинга
  assert.equal(placementHint(nextPlacement(initialPlacement, frame(0, { trackingNormal: false, trackingIssue: "motion" }))), "ar.fast");
});
