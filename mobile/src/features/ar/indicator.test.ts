/**
 * Тесты плавного переключения подсветки. Запуск: npm run test:unit
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { approach, INDICATOR_RULES, stepGlow } from "./indicator.ts";

const animate = (from: number, green: boolean, ms: number, step = 16) => {
  let v = from;
  for (let t = 0; t < ms; t += step) v = stepGlow(v, green, step);
  return v;
};

test("в зелёный — плавно, за toGreenMs", () => {
  const half = animate(0, true, INDICATOR_RULES.toGreenMs / 2);
  assert.ok(half > 0.3 && half < 0.7, `на половине пути ${half}`);
  assert.equal(animate(0, true, INDICATOR_RULES.toGreenMs + 16), 1);
});

test("в красный — быстрее, чем в зелёный", () => {
  assert.ok(INDICATOR_RULES.toRedMs < INDICATOR_RULES.toGreenMs);
  assert.equal(animate(1, false, INDICATOR_RULES.toRedMs + 16), 0);
});

test("смена направления посреди перехода продолжается с текущего значения, без скачка", () => {
  const mid = animate(0, true, 100);
  const next = stepGlow(mid, false, 16);
  assert.ok(next < mid && mid - next < 0.2);
});

test("значение не выходит за 0…1 и не меняется без времени", () => {
  assert.equal(approach(0.95, 1, 1000, 100, 100), 1);
  assert.equal(approach(0.05, 0, 1000, 100, 100), 0);
  assert.equal(approach(0.5, 1, 0, 100, 100), 0.5);
  assert.equal(approach(0.5, 1, Number.NaN, 100, 100), 0.5);
});
