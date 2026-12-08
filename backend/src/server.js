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

export function configureHttpServerTimeouts(server) {
  // Exceed typical PaaS reverse-proxy idle timeouts (60s) to prevent upstream 502 resets.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = 30000;
  return server;
}

async function startServer() {
  await prisma.$connect();

  const cleanupTimer = startSessionCleanupScheduler();
  const listenArgs = env.HOST ? [env.PORT, env.HOST] : [env.PORT];
  const server = app.listen(...listenArgs, () => {
    console.log(`CATS API server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
  configureHttpServerTimeouts(server);

  let shuttingDown = false;
  const shutdown = async (signal, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down CATS API server...`);
    if (cleanupTimer) clearInterval(cleanupTimer);

    const forceTimer = setTimeout(async () => {
      console.error('Forced shutdown after timeout waiting for open connections');
      await disconnectPrisma().catch(() => {});
      process.exit(1);
    }, env.SHUTDOWN_TIMEOUT_MS);
    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }

    server.close(async () => {
      clearTimeout(forceTimer);
      await disconnectPrisma().catch(() => {});
      process.exit(exitCode);
    });
    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    console.error('[CATS UnhandledRejection]', msg.replace(/mysql:\/\/\S+/gi, 'mysql://[REDACTED]'));
  });
  process.on('uncaughtException', (err) => {
    console.error('[CATS UncaughtException]', err?.name ?? 'Error', (err?.message ?? '').replace(/mysql:\/\/\S+/gi, 'mysql://[REDACTED]'));
    shutdown('uncaughtException', 1);
  });
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  startServer().catch(async (err) => {
    const msg = String(err?.message ?? err).replace(/mysql:\/\/\S+/gi, 'mysql://[REDACTED]');
    console.error('Failed to start CATS API server:', msg);
    await disconnectPrisma();
    process.exit(1);
  });
}
