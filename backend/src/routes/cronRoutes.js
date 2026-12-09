import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { cleanupExpiredAndRevokedSessions } from '../scripts/cleanupSessions.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';

const router = Router();

function verifyBearerSecret(authHeader, expectedSecret) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

router.get(
  '/cleanup-sessions',
  asyncHandler(async (req, res) => {
    const secret = env.CRON_SECRET || process.env.CRON_SECRET;
    if (!secret) {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Cron endpoint is not configured');
    }
    if (!verifyBearerSecret(req.headers.authorization, secret)) {
      throw new UnauthorizedError('Invalid cron authorization');
    }

    const result = await cleanupExpiredAndRevokedSessions();
    return res.status(200).json({
      ok: true,
      ...result
    });
  })
);

export default router;
