import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { UnauthorizedError } from '../utils/errors.js';

export const SESSION_COOKIE_NAME = 'cats_session';

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: env.SESSION_TTL_MS
  };
}

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (!token) {
      throw new UnauthorizedError('Authentication required');
    }

    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production',
        path: '/'
      });
      throw new UnauthorizedError('Invalid or expired session token');
    }

    if (!payload?.jti || !payload?.sub) {
      throw new UnauthorizedError('Malformed session token');
    }

    const session = await prisma.session.findUnique({
      where: { id: String(payload.jti) },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            department: true,
            isActive: true
          }
        }
      }
    });

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production',
        path: '/'
      });
      throw new UnauthorizedError('Session has expired or been revoked');
    }

    if (!session.user || !session.user.isActive) {
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production',
        path: '/'
      });
      throw new UnauthorizedError('Account is inactive');
    }

    req.user = {
      id: session.user.id,
      fullName: session.user.fullName,
      email: session.user.email,
      role: session.user.role,
      department: session.user.department
    };
    req.sessionId = session.id;
    return next();
  } catch (err) {
    return next(err);
  }
}
