/**
 * Тесты форматирования сумм и разбора ответов кошелька. Запуск: npm run test:unit
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { compactAmount, groupDigits, insufficientFunds, parseAmount, parseSignedAmount, safeReturnPath, txSign, txTone } from "../i18n/shared/wallet.ts";

test("compactAmount: короткая запись для бейджа", () => {
  assert.equal(compactAmount(0), "0");
  assert.equal(compactAmount(500), "500");
  assert.equal(compactAmount(999), "999");
  assert.equal(compactAmount(1_000), "1K");
  assert.equal(compactAmount(1_250), "1.2K");
  assert.equal(compactAmount(9_999), "9.9K");
  assert.equal(compactAmount(12_500), "12K");
  assert.equal(compactAmount(125_000), "125K");
  assert.equal(compactAmount(999_999), "999K");
  assert.equal(compactAmount(1_200_000), "1.2M");
  assert.equal(compactAmount(1_000_000), "1M");
  assert.equal(compactAmount(25_000_000), "25M");
  assert.equal(compactAmount(-5), "0");
});

test("compactAmount никогда не завышает остаток", () => {
  // 1 999 не должно показываться как 2K
  assert.equal(compactAmount(1_999), "1.9K");
  assert.equal(compactAmount(1_999_999), "1.9M");
});

test("groupDigits разделяет разряды", () => {
  assert.equal(groupDigits(0), "0");
  assert.equal(groupDigits(500), "500");
  assert.equal(groupDigits(1_250_000), "1 250 000");
  assert.equal(groupDigits(-5000), "−5 000");
});

test("parseAmount принимает только целые суммы", () => {
  assert.equal(parseAmount("10000"), 10000);
  assert.equal(parseAmount("10 000"), 10000);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("1.5"), null);
  assert.equal(parseAmount("-100"), null);
  assert.equal(parseAmount("1e4"), null);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parseSignedAmount("-500"), -500);
  assert.equal(parseSignedAmount("−500"), -500);
  assert.equal(parseSignedAmount("+700"), 700);
  assert.equal(parseSignedAmount("5,5"), null);
});

test("insufficientFunds разбирает ответ 402", () => {
  assert.deepEqual(insufficientFunds({ status: 402, code: "INSUFFICIENT_FUNDS", errors: { balance: 300, price: 500, missing: 200 } }), { balance: 300, price: 500, missing: 200 });
  assert.equal(insufficientFunds({ status: 409, code: "LOCATION_FULL" }), null);
  assert.equal(insufficientFunds({ code: "INSUFFICIENT_FUNDS" }), null);
  assert.equal(insufficientFunds(null), null);
});

test("знак и тон операции", () => {
  assert.equal(txSign({ direction: "credit", status: "completed" }), "+");
  assert.equal(txSign({ direction: "debit", status: "completed" }), "−");
  assert.equal(txSign({ direction: "debit", status: "failed" }), "");
  assert.equal(txTone({ type: "topup", direction: "credit", status: "completed" }), "credit");
  assert.equal(txTone({ type: "charge", direction: "debit", status: "completed" }), "debit");
  assert.equal(txTone({ type: "refund", direction: "credit", status: "completed" }), "refund");
  assert.equal(txTone({ type: "charge", direction: "debit", status: "failed" }), "failed");
});

test("safeReturnPath пропускает только внутренние пути", () => {
  assert.equal(safeReturnPath("/publish", "/wallet"), "/publish");
  assert.equal(safeReturnPath("/profile?tab=1", "/wallet"), "/profile?tab=1");
  assert.equal(safeReturnPath("https://evil.example", "/wallet"), "/wallet");
  assert.equal(safeReturnPath("//evil.example", "/wallet"), "/wallet");
  assert.equal(safeReturnPath("/\\evil", "/wallet"), "/wallet");
  assert.equal(safeReturnPath("javascript:alert(1)", "/wallet"), "/wallet");
  assert.equal(safeReturnPath(undefined, "/wallet"), "/wallet");
});
