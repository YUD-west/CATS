import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export function createLoginRateLimiter() {
  return rateLimit({
    windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
    max: env.LOGIN_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    // Count only failed login attempts so shared campus IPs do not lock out legitimate logins.
    skipSuccessfulRequests: true,
    // Safely ignore spoofed X-Forwarded-For when trust proxy is disabled without console noise.
    validate: { xForwardedForHeader: false },
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many login attempts. Please try again later.'
      }
    }
  });
}

export const loginRateLimiter = createLoginRateLimiter();
