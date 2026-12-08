import cors from 'cors';
import helmet from 'helmet';
import { env } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null
    }
  }
});

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new ForbiddenError('Origin not allowed by CORS policy'));
  },
  credentials: true
});

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfOriginGuard(req, _res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    if (!env.ALLOWED_ORIGINS.includes(origin)) {
      return next(new ForbiddenError('CSRF protection: untrusted request origin'));
    }
  } else if (referer) {
    let refOrigin = '';
    try {
      refOrigin = new URL(referer).origin;
    } catch {
      return next(new ForbiddenError('CSRF protection: malformed referer'));
    }
    if (!env.ALLOWED_ORIGINS.includes(refOrigin)) {
      return next(new ForbiddenError('CSRF protection: untrusted request referer'));
    }
  }

  // Reject simple HTML form submissions from browsers when Origin/Referer is present.
  if (origin || referer) {
    const isJson = Boolean(req.is('application/json'));
    const hasCustomHeader = req.headers['x-requested-with'] === 'fetch';
    if (!isJson && !hasCustomHeader) {
      return next(
        new ForbiddenError(
          'CSRF protection: state-changing browser requests must send JSON or X-Requested-With header'
        )
      );
    }
  }

  return next();
}
