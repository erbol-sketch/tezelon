/**
 * Тесты стабилизации позы листовки на стене. Запуск: npm run test:unit
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vec3 } from "./placement.ts";
import { angleDiff, type FlyerPose, flyerTarget, initialStabilizer, nextStabilizer, poseChanged, STABILIZER_RULES, type StabilizerState, wallNormal } from "./stabilizer.ts";

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const noise = (i: number, amp: number) => amp * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);
/** Стена z = −0.6, лицом к камере в начале координат (yaw = 0) */
const onWall = (x: number, y = 0, yaw = 0): FlyerPose => flyerTarget([x, y, -0.6], yaw);
const feed = (targets: [FlyerPose, number][], start: StabilizerState = initialStabilizer) => targets.reduce((s, [p, t]) => nextStabilizer(s, p, t), start);

test("первая цель — сразу на месте, без «въезда» из начала координат", () => {
  const s = nextStabilizer(initialStabilizer, onWall(0.1), 0);
  assert.deepEqual(s.pose?.position, onWall(0.1).position);
});

test("листовка вынесена перед стеной по нормали к камере (не проваливается в стену)", () => {
  for (const yaw of [0, 37, 90, -120, 180]) {
    const hit: Vec3 = [0.3, 1.2, -0.4];
    const p = flyerTarget(hit, yaw);
    const n = wallNormal(yaw);
    const along = (p.position[0] - hit[0]) * n[0] + (p.position[1] - hit[1]) * n[1] + (p.position[2] - hit[2]) * n[2];
    assert.ok(Math.abs(along - STABILIZER_RULES.wallOffset) < 1e-9, `yaw ${yaw}`);
  }
});

test("дрожание hit-test при неподвижном телефоне подавляется в несколько раз", () => {
  const amp = 0.006; // ±6 мм шума прицела
  let s = initialStabilizer;
  let maxRaw = 0;
  let maxOut = 0;
  for (let i = 0; i < 90; i++) {
    const target = onWall(noise(i, amp), noise(i + 9, amp));
    s = nextStabilizer(s, target, i * 33);
    if (i > 30) {
      maxRaw = Math.max(maxRaw, dist(target.position, onWall(0).position));
      maxOut = Math.max(maxOut, dist(s.pose!.position, onWall(0).position));
    }
  }
  assert.ok(maxOut < maxRaw / 3, `шум на входе ${maxRaw}, на выходе ${maxOut}`);
});

test("при ведении вдоль стены листовка почти не отстаёт (адаптивный срез)", () => {
  const speed = 0.5; // м/с
  let s = initialStabilizer;
  let lag = 0;
  for (let t = 0; t <= 1000; t += 33) {
    const target = onWall((speed * t) / 1000);
    s = nextStabilizer(s, target, t);
    lag = dist(s.pose!.position, target.position);
  }
  // за ~1 кадр (33 мс) прицел проходит 1,65 см; отставание должно быть того же порядка, а не десятки см
  assert.ok(lag < 0.035, `отставание ${lag} м`);
});

test("адаптивность: с ростом скорости отставание по времени уменьшается", () => {
  const lagMs = (speed: number) => {
    let s = initialStabilizer;
    let lag = 0;
    for (let t = 0; t <= 1000; t += 33) {
      const target = onWall((speed * t) / 1000);
      s = nextStabilizer(s, target, t);
      lag = dist(s.pose!.position, target.position) / speed;
    }
    return lag * 1000;
  };
  assert.ok(lagMs(0.6) < lagMs(0.05), `${lagMs(0.6)} мс против ${lagMs(0.05)} мс`);
});

test("сглаженная точка остаётся на плоскости стены (не уходит внутрь)", () => {
  let s = initialStabilizer;
  for (let i = 0; i < 60; i++) {
    s = nextStabilizer(s, onWall(Math.sin(i / 5) * 0.2, Math.cos(i / 7) * 0.1), i * 33);
    assert.ok(Math.abs(s.pose!.position[2] - (-0.6 + STABILIZER_RULES.wallOffset)) < 1e-9);
  }
});

test("одиночный выброс hit-test в случайную точку игнорируется", () => {
  let s = feed([...Array(20)].map((_, i) => [onWall(0), i * 33] as [FlyerPose, number]));
  const before = s.pose!;
  s = nextStabilizer(s, flyerTarget([1.5, -0.4, -2.5], 0), 700);
  assert.deepEqual(s.pose, before, "листовка не прыгает");
  s = nextStabilizer(s, onWall(0.002), 733);
  assert.ok(dist(s.pose!.position, before.position) < 0.003);
  assert.equal(s.jump, null);
});

test("устойчивый перевод прицела на другое место принимается после подтверждения", () => {
  let s = feed([...Array(20)].map((_, i) => [onWall(0), i * 33] as [FlyerPose, number]));
  const far = flyerTarget([0.8, 0, -0.9], 0);
  let t = 700;
  for (; t < 700 + STABILIZER_RULES.jumpConfirmMs; t += 33) {
    s = nextStabilizer(s, far, t);
    assert.ok(dist(s.pose!.position, onWall(0).position) < 1e-9, "ещё ждём подтверждения");
  }
  s = nextStabilizer(s, far, t);
  assert.deepEqual(s.pose?.position, far.position);
});

test("переход на другую стену (угол > 20°) — сразу на новую стену, без пролёта сквозь угол", () => {
  let s = feed([...Array(20)].map((_, i) => [onWall(0), i * 33] as [FlyerPose, number]));
  const side = flyerTarget([0.05, 0, -0.55], 90);
  let t = 700;
  for (; t <= 700 + STABILIZER_RULES.jumpConfirmMs + 33; t += 33) s = nextStabilizer(s, side, t);
  assert.equal(s.pose?.yaw, 90);
  assert.deepEqual(s.pose?.position, side.position);
});

test("ориентация: листовка вертикальна, угол сглаживается через ±180° по короткой дуге", () => {
  let s = nextStabilizer(initialStabilizer, onWall(0, 0, 179), 0);
  s = nextStabilizer(s, onWall(0, 0, -179), 33);
  const yaw = s.pose!.yaw;
  assert.ok(Math.abs(angleDiff(yaw, 180)) <= 1.01, `получено ${yaw}`);
});

test("мелкие изменения позы в сцену не отправляются", () => {
  const a = onWall(0);
  assert.equal(poseChanged(a, { position: [a.position[0] + 0.0001, a.position[1], a.position[2]], yaw: a.yaw + 0.01 }), false);
  assert.equal(poseChanged(a, { position: [a.position[0] + 0.002, a.position[1], a.position[2]], yaw: a.yaw }), true);
  assert.equal(poseChanged(a, null), true);
  assert.equal(poseChanged(null, null), false);
});

test("некорректные числа и время из прошлого игнорируются", () => {
  const s = nextStabilizer(initialStabilizer, onWall(0), 100);
  assert.equal(nextStabilizer(s, { position: [Number.NaN, 0, 0], yaw: 0 }, 133), s);
  assert.equal(nextStabilizer(s, onWall(0.1), 50), s);
});

test("пачка событий с одинаковым временем не вызывает рывка", () => {
  let s = feed([...Array(20)].map((_, i) => [onWall(0), i * 33] as [FlyerPose, number]));
  s = nextStabilizer(s, onWall(0.01), 660);
  s = nextStabilizer(s, onWall(0.02), 660);
  assert.ok(Number.isFinite(s.pose!.position[0]));
  assert.ok(s.pose!.position[0] <= 0.02 + 1e-9);
});
