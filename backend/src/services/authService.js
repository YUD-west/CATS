import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env, isDemoModeEnabled } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { DEMO_USERS, ensureCampusDemoData } from '../scripts/seedCampus.js';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

// Pre-computed bcrypt hash used solely to equalize timing when an email is unknown.
const DUMMY_PASSWORD_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5uY8Y6sB9L0N5uY8Y6sB9L0N5uY8Y6W';

async function issueUserSession(
  user,
  { ipAddress, userAgent, auditAction = 'LOGIN_SUCCESS', extraDetails = {} }
) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.session.create({
      data: {
        id: jti,
        userId: user.id,
        expiresAt,
        ipAddress: ipAddress ? String(ipAddress).slice(0, 45) : null,
        userAgent: userAgent ? String(userAgent).slice(0, 255) : null
      }
    });

    await createAuditLog(tx, {
      actorId: user.id,
      action: auditAction,
      entityType: 'AUTH',
      entityId: user.id,
      details: { sessionId: jti, ...extraDetails },
      ipAddress
    });
  });

  const token = jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      jti
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN
    }
  );

  return {
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      department: user.department
    }
  };
}

export async function login({ email, password, ipAddress, userAgent }) {
  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    await createAuditLog(prisma, {
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      details: { email, reason: 'UNKNOWN_USER' },
      ipAddress
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    await createAuditLog(prisma, {
      actorId: user.id,
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      entityId: user.id,
      details: { reason: 'INVALID_PASSWORD' },
      ipAddress
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  if (!user.isActive) {
    await createAuditLog(prisma, {
      actorId: user.id,
      action: 'LOGIN_BLOCKED_INACTIVE',
      entityType: 'AUTH',
      entityId: user.id,
      details: { reason: 'INACTIVE_ACCOUNT' },
      ipAddress
    });
    throw new ForbiddenError('Account is deactivated. Contact an administrator.');
  }

  return issueUserSession(user, { ipAddress, userAgent });
}

export async function demoLogin({ role, ipAddress, userAgent }) {
  if (!isDemoModeEnabled()) {
    throw new NotFoundError('Demo mode is not enabled on this deployment');
  }

  await ensureCampusDemoData({ includeSampleActivity: true });

  const spec = DEMO_USERS[role];
  const user = await prisma.user.findUnique({
    where: { email: spec.email }
  });

  if (!user || !user.isActive) {
    throw new ForbiddenError('Demo account is inactive');
  }

  return issueUserSession(user, {
    ipAddress,
    userAgent,
    auditAction: 'DEMO_LOGIN_SUCCESS',
    extraDetails: { demoRole: role }
  });
}

export async function logout({ userId, sessionId, ipAddress }) {
  await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: {
        id: sessionId,
        userId,
        revokedAt: null
      },
      data: {
        revokedAt: new Date(),
        revocationReason: 'USER_LOGOUT'
      }
    });

    await createAuditLog(tx, {
      actorId: userId,
      action: 'LOGOUT',
      entityType: 'AUTH',
      entityId: userId,
      details: { sessionId },
      ipAddress
    });
  });
}

export async function logoutAll({ userId, ipAddress }) {
  const result = await prisma.$transaction(async (tx) => {
    const revoked = await tx.session.updateMany({
      where: {
        userId,
        revokedAt: null
      },
      data: {
        revokedAt: new Date(),
        revocationReason: 'LOGOUT_ALL'
      }
    });

    await createAuditLog(tx, {
      actorId: userId,
      action: 'LOGOUT_ALL',
      entityType: 'AUTH',
      entityId: userId,
      details: { revokedCount: revoked.count },
      ipAddress
    });

    return revoked.count;
  });

  return { revokedCount: result };
}

export async function changePassword({ userId, currentSessionId, currentPassword, newPassword, ipAddress }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true, isActive: true }
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError('Account unavailable');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  const newHash = await bcrypt.hash(newPassword, 12);

  const revokedOthersCount = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newHash }
    });

    // Preserved Requirement #2: revoke all OTHER active sessions, preserving currentSessionId.
    const revoked = await tx.session.updateMany({
      where: {
        userId,
        id: { not: currentSessionId },
        revokedAt: null
      },
      data: {
        revokedAt: new Date(),
        revocationReason: 'PASSWORD_CHANGED'
      }
    });

    await createAuditLog(tx, {
      actorId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: userId,
      details: { revokedOtherSessions: revoked.count, preservedSessionId: currentSessionId },
      ipAddress
    });

    return revoked.count;
  });

  return { revokedOtherSessions: revokedOthersCount };
}
