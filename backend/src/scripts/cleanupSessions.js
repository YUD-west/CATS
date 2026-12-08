import { pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { prisma, disconnectPrisma } from '../config/prisma.js';

/**
 * Deletes expired and revoked sessions past the retention window in bounded batches.
 * Strictly touches only `sessions` and never modifies or deletes `audit_logs`.
 */
export async function cleanupExpiredAndRevokedSessions(
  retentionDays = env.SESSION_RETENTION_DAYS,
  batchSize = 1000,
  db = prisma
) {
  const safeDays = Math.max(1, Math.trunc(Number(retentionDays)));
  const safeBatch = Math.max(1, Math.min(5000, Math.trunc(Number(batchSize))));

  let totalDeleted = 0;
  while (true) {
    const affected = await db.$executeRaw`
      DELETE FROM sessions
      WHERE (
        expires_at < DATE_SUB(NOW(), INTERVAL ${safeDays} DAY)
        OR (revoked_at IS NOT NULL AND revoked_at < DATE_SUB(NOW(), INTERVAL ${safeDays} DAY))
      )
      LIMIT ${safeBatch}
    `;
    const deletedCount = Number(affected);
    totalDeleted += deletedCount;
    if (deletedCount < safeBatch) {
      break;
    }
  }

  return { deletedSessions: totalDeleted, retentionDays: safeDays };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  cleanupExpiredAndRevokedSessions()
    .then((res) => {
      console.log(
        `Session cleanup completed: removed ${res.deletedSessions} session(s) older than ${res.retentionDays} day(s).`
      );
    })
    .catch((err) => {
      console.error(`Session cleanup failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectPrisma();
    });
}
