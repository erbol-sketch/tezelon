/**
 * Тесты логики AR-размещения (без устройства). Запуск: npm run test:unit
 * Node 24 выполняет TypeScript напрямую (type stripping).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canCapture, type FrameInput, initialPlacement, nextPlacement, PLACEMENT_RULES, type PlacementState } from "./placement.ts";

const cam: [number, number, number] = [0, 0, 0];
const wallAt = (z: number) => [{ type: "ExistingPlaneUsingExtent", transform: { position: [0, 0, -z] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } }];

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
  assert.equal(s.status, "searching");
});

test("без обнаруженной вертикальной плоскости размещение невозможно", () => {
  const s = run([frame(0, { hasVerticalPlane: false }), frame(1000, { hasVerticalPlane: false })]);
  assert.equal(s.status, "searching");
});

test("короткий пропуск hit-test не сбрасывает стену, долгий — сбрасывает", () => {
  const ready = run([frame(0), frame(500)]);
  const gap = nextPlacement(ready, frame(600, { hits: [] }));
  assert.equal(gap.status, "ready");
  // но для съёмки нужен свежий hit-test
  assert.equal(canCapture(gap, 900), false);
  const gone = nextPlacement(gap, frame(500 + PLACEMENT_RULES.hitGraceMs + 50, { hits: [] }));
  assert.equal(gone.status, "searching");
});

test("некорректные числа от трекинга игнорируются", () => {
  const hits = [{ type: "ExistingPlaneUsingExtent", transform: { position: [Number.NaN, 0, -0.5] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] } }];
  assert.equal(run([frame(0, { hits })]).status, "searching");
});

test("выбирается ближайшая стена", () => {
  const hits = [...wallAt(2), ...wallAt(0.7)];
  const s = run([frame(0, { hits })]);
  assert.ok(Math.abs((s.distance ?? 0) - 0.7) < 1e-9);
});
