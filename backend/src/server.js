import app from './app.js';
import { isCloudinaryConfigured } from './config/cloudinary.js';
import { connectDB, disconnectDB } from './config/db.js';
import config from './config/env.js';
import { startSessionCleanupJob } from './jobs/cleanupPublicationSessions.js';
import { startExpirationJob } from './jobs/expireAdvertisements.js';
import { ensureDefaultCategories } from './services/category.service.js';

const start = async () => {
  await connectDB();
  console.log('[db] connected to MongoDB');

  await ensureDefaultCategories();

  if (!isCloudinaryConfigured()) {
    console.warn('[cloudinary] not configured — image upload endpoints will respond with 503');
  }

  const stopJobs = [];
  if (config.jobs.enabled) {
    stopJobs.push(startExpirationJob(config.jobs.expirationIntervalMs));
    stopJobs.push(startSessionCleanupJob(config.jobs.sessionCleanupIntervalMs));
  }

  const server = app.listen(config.port, () => {
    console.log(`[server] listening on http://localhost:${config.port} (${config.nodeEnv})`);
    console.log(`[server] API docs: http://localhost:${config.port}/api-docs`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    stopJobs.forEach((stop) => stop());
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandled rejection:', reason);
});

start().catch((err) => {
  console.error('[server] failed to start:', err.message);
  process.exit(1);
});
