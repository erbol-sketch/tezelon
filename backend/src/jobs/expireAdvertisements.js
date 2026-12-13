import { expireDueAdvertisements } from '../services/lifecycle.service.js';

/**
 * Фоновая задача истечения объявлений. Запускается по интервалу,
 * не допускает наложения запусков. Даже при нескольких экземплярах сервера
 * каждое объявление переводится в expired (и счётчик уменьшается) ровно
 * один раз благодаря атомарному условному переходу статуса.
 *
 * Публичная выдача не зависит от этой задачи: срок проверяется в каждом запросе.
 */
let running = false;

export const runExpirationOnce = async () => {
  if (running) return 0;
  running = true;
  try {
    let total = 0;
    let batch;
    do {
      batch = await expireDueAdvertisements({ batchSize: 500 });
      total += batch;
    } while (batch === 500);
    return total;
  } finally {
    running = false;
  }
};

export const startExpirationJob = (intervalMs) => {
  const tick = async () => {
    try {
      const expired = await runExpirationOnce();
      if (expired > 0) console.log(`[jobs] expired ${expired} advertisement(s)`);
    } catch (err) {
      console.error('[jobs] expiration job failed:', err);
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
};
