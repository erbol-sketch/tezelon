import { cleanupStaleSessions } from '../services/publication.service.js';

/** Периодически удаляет просроченные сессии публикации и их изображения. */
export const startSessionCleanupJob = (intervalMs) => {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const removed = await cleanupStaleSessions();
      if (removed > 0) console.log(`[jobs] removed ${removed} stale publication session(s)`);
    } catch (err) {
      console.error('[jobs] session cleanup failed:', err);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
};
