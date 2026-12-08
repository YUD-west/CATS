import { pathToFileURL } from 'node:url';
import { env } from './config/env.js';
import { disconnectPrisma, prisma } from './config/prisma.js';
import { cleanupExpiredAndRevokedSessions } from './scripts/cleanupSessions.js';
import app from './app.js';

export function startSessionCleanupScheduler({
  nodeEnv = env.NODE_ENV,
  intervalMs = env.SESSION_CLEANUP_INTERVAL_MS,
  cleanupFn = cleanupExpiredAndRevokedSessions
} = {}) {
  if (nodeEnv === 'test' || intervalMs <= 0) {
    return null;
  }

  const runSafely = async () => {
    try {
      await cleanupFn();
    } catch (err) {
      console.error('[CATS Session Cleanup]', err?.message ?? err);
    }
  };

  const timer = setInterval(runSafely, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}

async function startServer() {
  await prisma.$connect();

  const cleanupTimer = startSessionCleanupScheduler();
  const server = app.listen(env.PORT, () => {
    console.log(`CATS API server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down CATS API server...`);
    if (cleanupTimer) clearInterval(cleanupTimer);
    server.close(async () => {
      await disconnectPrisma();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  startServer().catch(async (err) => {
    console.error('Failed to start CATS API server:', err.message);
    await disconnectPrisma();
    process.exit(1);
  });
}
