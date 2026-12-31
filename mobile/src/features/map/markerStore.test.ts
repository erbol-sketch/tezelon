/** Тесты загрузки точек карты (без устройства и сети). Запуск: npm run test:unit */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { MapLocation } from "@/types/domain";
import { type Bounds, countVisible, emptyStore, isCovered, MAP_RULES, mergeResponse, requestBounds, toBbox } from "./markerStore.ts";

const place = (id: string, lng: number, lat: number, count = 1): MapLocation =>
  ({ locationId: id, name: id, coordinates: { type: "Point", coordinates: [lng, lat] }, surfaceType: "wall", maxAdvertisements: 20, activeAdvertisementsCount: count, markerColor: "neutral", previews: [] }) as MapLocation;
const ids = (items: MapLocation[]) => items.map((i) => i.locationId).join();
const A: Bounds = [0, 0, 10, 10];
const B: Bounds = [10.1, 0, 20, 10];

test("запас вокруг области: небольшой сдвиг не требует запроса, большой — требует", () => {
  const visible: Bounds = [69.2, 41.2, 69.3, 41.3];
  const area = requestBounds(visible) as Bounds;
  assert.equal(toBbox(area), "69.15000,41.15000,69.35000,41.35000");
  const s = mergeResponse(emptyStore, area, [], 0);
  assert.equal(isCovered(s, [69.23, 41.22, 69.33, 41.32], 1000), true);
  assert.equal(isCovered(s, [69.22, 41.22, 69.24, 41.24], 1000), true);
  assert.equal(isCovered(s, [69.3, 41.2, 69.4, 41.3], 1000), false);
});

test("bbox остаётся в границах, которые принимает backend", () => {
  assert.deepEqual(requestBounds([-200, -95, 200, 95]), [-180, -90, 180, 90]);
  assert.deepEqual(requestBounds([170, 80, 179, 89]), [165.5, 75.5, 180, 90]);
  assert.equal(requestBounds([5, 5, 5, 5]), null);
  assert.equal(requestBounds([Number.NaN, 0, 1, 1]), null);
});

test("данные устаревают и запрашиваются снова", () => {
  const s = mergeResponse(emptyStore, A, [], 0);
  assert.equal(isCovered(s, [1, 1, 2, 2], MAP_RULES.freshMs - 1), true);
  assert.equal(isCovered(s, [1, 1, 2, 2], MAP_RULES.freshMs), false);
});

test("новая область добавляет точки и не убирает прежние, дублей нет", () => {
  let s = mergeResponse(emptyStore, A, [place("a", 1, 1), place("b", 9, 9)], 0);
  s = mergeResponse(s, B, [place("c", 15, 5)], 1000);
  assert.equal(ids(s.items), "a,b,c");
  s = mergeResponse(s, [5, 5, 20, 10], [place("b", 9, 9), place("c", 15, 5)], 2000);
  assert.equal(ids(s.items), "a,b,c");
  assert.equal(countVisible(s.items, A), 2);
});

test("точка, исчезнувшая на сервере, удаляется внутри загруженной области", () => {
  let s = mergeResponse(emptyStore, A, [place("a", 1, 1), place("b", 9, 9)], 0);
  s = mergeResponse(s, A, [place("b", 9, 9)], 1000);
  assert.equal(ids(s.items), "b");
});

test("повтор тех же данных не создаёт новый массив, изменение счётчика — создаёт", () => {
  const s1 = mergeResponse(emptyStore, A, [place("b", 2, 2), place("a", 1, 1)], 0);
  const s2 = mergeResponse(s1, A, [place("a", 1, 1), place("b", 2, 2)], 1000);
  assert.equal(s2.items, s1.items);
  const s3 = mergeResponse(s2, A, [place("a", 1, 1, 4), place("b", 2, 2)], 2000);
  assert.notEqual(s3.items, s2.items);
  assert.equal(s3.items[0].activeAdvertisementsCount, 4);
});

test("запоздавший старый ответ не затирает новый", () => {
  let s = mergeResponse(emptyStore, A, [place("a", 1, 1, 5)], 2000);
  s = mergeResponse(s, A, [place("a", 1, 1, 1)], 1000);
  assert.equal(s.items[0].activeAdvertisementsCount, 5);
});

test("точки вне области не хранятся бесконечно", () => {
  let s = mergeResponse(emptyStore, A, [place("a", 1, 1)], 0);
  s = mergeResponse(s, B, [], MAP_RULES.keepMs);
  assert.equal(s.items.length, 0);
});

test("неполный ответ (лимит backend) не считается покрытием при приближении", () => {
  const many = Array.from({ length: MAP_RULES.serverLimit }, (_, i) => place(`p${i}`, (i % 100) / 10, 5));
  const s = mergeResponse(emptyStore, A, many, 0);
  assert.equal(isCovered(s, [2.5, 2.5, 7.5, 7.5], 1), true);
  assert.equal(isCovered(s, [4, 4, 5, 5], 1), false);
});

test("число точек ограничено: отбрасываются далёкие, а их область грузится заново", () => {
  const many = (p: string, x: number) => Array.from({ length: 600 }, (_, i) => place(`${p}${i}`, x + (i % 60) / 10, 5));
  let s = mergeResponse(emptyStore, A, many("a", 1), 0);
  s = mergeResponse(s, B, many("b", 12), 1000);
  assert.equal(s.items.length, MAP_RULES.maxItems);
  assert.equal(s.items.filter((i) => i.locationId.startsWith("b")).length, 600);
  assert.equal(isCovered(s, [1, 1, 9, 9], 2000), false);
  assert.equal(isCovered(s, [11, 1, 19, 9], 2000), true);
});
