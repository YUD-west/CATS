import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

const RATE_LIMIT_ERROR = {
  error: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many login attempts. Please try again later.'
  }
};

export async function checkSharedLoginFailureLimit(ipAddress) {
  if (!ipAddress) {
    return { limited: false, remaining: env.LOGIN_RATE_LIMIT_MAX, resetSeconds: 0 };
  }

  const normalizedIp = String(ipAddress).slice(0, 45);
  const windowMs = env.LOGIN_RATE_LIMIT_WINDOW_MS;
  const maxAttempts = env.LOGIN_RATE_LIMIT_MAX;
  const windowStart = new Date(Date.now() - windowMs);

  const count = await prisma.auditLog.count({
    where: {
      action: { in: ['LOGIN_FAILED', 'LOGIN_BLOCKED_INACTIVE'] },
      ipAddress: normalizedIp,
      createdAt: { gte: windowStart }
    }
  });

  if (count >= maxAttempts) {
    const oldest = await prisma.auditLog.findFirst({
      where: {
        action: { in: ['LOGIN_FAILED', 'LOGIN_BLOCKED_INACTIVE'] },
        ipAddress: normalizedIp,
        createdAt: { gte: windowStart }
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true }
    });
    const resetMs = oldest
      ? Math.max(1000, oldest.createdAt.getTime() + windowMs - Date.now())
      : windowMs;
    return {
      limited: true,
      remaining: 0,
      resetSeconds: Math.ceil(resetMs / 1000)
    };
  }

  return {
    limited: false,
    remaining: Math.max(0, maxAttempts - count),
    resetSeconds: Math.ceil(windowMs / 1000)
  };
}

export function createLoginRateLimiter() {
  const memoryLimiter = rateLimit({
    windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
    max: env.LOGIN_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    // Count only failed login attempts so shared campus IPs do not lock out legitimate logins.
    skipSuccessfulRequests: true,
    // Safely ignore spoofed X-Forwarded-For when trust proxy is disabled without console noise.
    validate: { xForwardedForHeader: false },
    message: RATE_LIMIT_ERROR
  });

  return async function loginRateLimitMiddleware(req, res, next) {
    try {
      const shared = await checkSharedLoginFailureLimit(req.ip);
      if (shared.limited) {
        res.setHeader('RateLimit-Limit', String(env.LOGIN_RATE_LIMIT_MAX));
        res.setHeader('RateLimit-Remaining', '0');
        res.setHeader('RateLimit-Reset', String(shared.resetSeconds));
        return res.status(429).json(RATE_LIMIT_ERROR);
      }
      return memoryLimiter(req, res, next);
    } catch (err) {
      return next(err);
    }
  };
}

export const loginRateLimiter = createLoginRateLimiter();
