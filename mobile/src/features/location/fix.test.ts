/** Тесты оценки координат (без устройства). Запуск: npm run test:unit */
import assert from "node:assert/strict";
import { test } from "node:test";
import { betterFix, deltaFor, type GpsFix, MAX_FIX_AGE_MS, rateFix, toFix } from "./fix.ts";

const fix = (over: Partial<GpsFix> = {}): GpsFix => ({ latitude: 41.3, longitude: 69.2, accuracy: 5, timestamp: 100_000, ...over });

test("для публикации годятся только свежие координаты с точностью до 10 м", () => {
  assert.equal(rateFix(fix(), 100_500, 10), "ready");
  assert.equal(rateFix(fix({ accuracy: 10 }), 100_500, 10), "ready");
  assert.equal(rateFix(fix({ accuracy: 10.1 }), 100_500, 10), "weak");
  assert.equal(rateFix(fix(), 100_000 + MAX_FIX_AGE_MS + 1, 10), "searching");
});

test("неизвестная и недействительная точность не считается хорошей", () => {
  const raw = (accuracy: number | null) => toFix({ coords: { latitude: 1, longitude: 2, accuracy }, timestamp: 0 });
  assert.equal(rateFix(raw(null), 0, 10), "weak");
  assert.equal(rateFix(raw(-1), 0, 10), "weak");
});

test("лучший фикс — более точный, но устаревший не побеждает", () => {
  const precise = fix({ accuracy: 4 });
  const rough = fix({ accuracy: 60, timestamp: 101_000 });
  assert.equal(betterFix(precise, rough, 101_000), precise);
  assert.equal(betterFix(rough, precise, 101_000), precise);
  assert.equal(betterFix(precise, rough, 100_000 + MAX_FIX_AGE_MS + 1), rough);
});

test("при плохой точности карта показывает весь круг погрешности", () => {
  assert.equal(deltaFor(5, 0.01), 0.01);
  assert.ok(deltaFor(2000, 0.01) > 0.07);
  assert.equal(deltaFor(Number.POSITIVE_INFINITY, 0.01), 0.3);
});
