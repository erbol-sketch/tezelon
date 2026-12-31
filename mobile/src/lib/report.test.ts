/**
 * Тесты формы жалобы (общая логика приложения и сайта). Запуск: npm run test:unit
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { messages } from "../i18n/shared/messages.ts";
import {
  isReportFinal,
  REPORT_COMMENT_MAX,
  REPORT_REASONS,
  reportAvailability,
  reportPayload,
  singleFlight,
  validateReport,
} from "../i18n/shared/report.ts";

test("форма: шесть причин в порядке формы, у каждой есть перевод", () => {
  assert.deepEqual([...REPORT_REASONS], ["offensive", "inappropriate", "fraud", "spam", "misleading", "other"]);
  for (const r of REPORT_REASONS) assert.ok(`report.reason.${r}` in messages, r);
});

test("форма: без причины отправить нельзя", () => {
  assert.equal(validateReport({ reason: null, comment: "" }), "reportForm.pickReason");
  assert.equal(validateReport({ reason: "boring" as never, comment: "text" }), "reportForm.pickReason");
});

test("форма: комментарий необязателен, если причина выбрана", () => {
  for (const reason of REPORT_REASONS.filter((r) => r !== "other")) {
    assert.equal(validateReport({ reason, comment: "" }), null, reason);
    assert.equal(validateReport({ reason, comment: "   " }), null, reason);
  }
});

test("форма: для «Другое» нужно пояснение не короче 5 символов", () => {
  assert.equal(validateReport({ reason: "other", comment: "" }), "reportForm.explain");
  assert.equal(validateReport({ reason: "other", comment: "  abc   " }), "reportForm.explain");
  assert.equal(validateReport({ reason: "other", comment: "Wrong phone" }), null);
});

test("форма: комментарий не длиннее 1000 символов", () => {
  assert.equal(validateReport({ reason: "spam", comment: "x".repeat(REPORT_COMMENT_MAX) }), null);
  assert.equal(validateReport({ reason: "spam", comment: "x".repeat(REPORT_COMMENT_MAX + 1) }), "reportForm.tooLong");
});

test("отправка: комментарий обрезается, пустой не отправляется", () => {
  assert.deepEqual(reportPayload("ad1", { reason: "fraud", comment: "  prepayment  " }), { advertisementId: "ad1", reason: "fraud", description: "prepayment" });
  assert.deepEqual(reportPayload("ad1", { reason: "spam", comment: "   " }), { advertisementId: "ad1", reason: "spam" });
});

test("доступность: только опубликованное чужое объявление; гостю — вход", () => {
  assert.equal(reportAvailability({ status: "active", user: { _id: "u1" } }, "u2"), "available");
  assert.equal(reportAvailability({ status: "active", user: "u1" }, "u2"), "available");
  assert.equal(reportAvailability({ status: "active", user: { _id: "u1" } }, "u1"), "hidden");
  assert.equal(reportAvailability({ status: "active", user: "u1" }, "u1"), "hidden");
  assert.equal(reportAvailability({ status: "active", user: { _id: "u1" } }, null), "signIn");
  for (const status of ["pending", "rejected", "deleted", "expired"]) assert.equal(reportAvailability({ status, user: "u1" }, "u2"), "hidden");
});

test("статусы: решённые и отклонённые — окончательные", () => {
  assert.equal(isReportFinal("resolved"), true);
  assert.equal(isReportFinal("rejected"), true);
  assert.equal(isReportFinal("pending"), false);
  assert.equal(isReportFinal("reviewed"), false);
});

test("повторное нажатие во время отправки не отправляет жалобу второй раз", async () => {
  let calls = 0;
  let release!: () => void;
  const send = singleFlight(async (id: string) => {
    calls += 1;
    await new Promise<void>((r) => (release = r));
    return `sent ${id}`;
  });
  const first = send("a");
  assert.equal(send.isRunning(), true);
  assert.equal(await send("a"), undefined);
  assert.equal(await send("a"), undefined);
  release();
  assert.equal(await first, "sent a");
  assert.equal(calls, 1);
  assert.equal(send.isRunning(), false);
});

test("после ошибки можно отправить снова", async () => {
  let calls = 0;
  const send = singleFlight(async () => {
    calls += 1;
    if (calls === 1) throw new Error("network");
    return "ok";
  });
  await assert.rejects(send(), /network/);
  assert.equal(send.isRunning(), false);
  assert.equal(await send(), "ok");
  assert.equal(calls, 2);
});
