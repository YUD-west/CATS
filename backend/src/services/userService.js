import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

const USER_PUBLIC_SELECT = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  department: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
};

export async function listUsers() {
  return prisma.user.findMany({
    select: USER_PUBLIC_SELECT,
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }]
  });
}

export async function createUser({
  actorId,
  fullName,
  email,
  password,
  role,
  department = null,
  currentAdminPassword,
  ipAddress
}) {
  if (role === 'ADMIN') {
    const actingAdmin = await prisma.user.findUnique({
      where: { id: actorId },
      select: { id: true, role: true, isActive: true, passwordHash: true }
    });
    if (!actingAdmin || !actingAdmin.isActive || actingAdmin.role !== 'ADMIN') {
      throw new ForbiddenError('Only an active administrator may provision another administrator');
    }
    const valid = await bcrypt.compare(currentAdminPassword ?? '', actingAdmin.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Administrator password confirmation failed');
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        role,
        department: department ?? null,
        isActive: true
      },
      select: USER_PUBLIC_SELECT
    });

    await createAuditLog(tx, {
      actorId,
      action: role === 'ADMIN' ? 'ADMIN_CREATED_BY_ADMIN' : 'USER_CREATED',
      entityType: 'USER',
      entityId: user.id,
      details: { email: user.email, role: user.role, department: user.department },
      ipAddress
    });

    return user;
  });
}

export async function updateUser({ actorId, targetUserId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    // Lock target user row to validate role/isActive changes atomically.
    const lockedTargets = await tx.$queryRaw`
      SELECT id, full_name, email, role, department, is_active
      FROM users
      WHERE id = ${targetUserId}
      FOR UPDATE
    `;

    if (lockedTargets.length === 0) {
      throw new NotFoundError('User not found');
    }

    const current = lockedTargets[0];
    const nextIsActive = data.isActive !== undefined ? data.isActive : Boolean(current.is_active);
    const nextRole = data.role !== undefined ? data.role : current.role;

    if (targetUserId === actorId && nextIsActive === false) {
      throw new ConflictError('Administrators cannot deactivate their own account');
    }
    if (targetUserId === actorId && current.role === 'ADMIN' && nextRole !== 'ADMIN') {
      throw new ConflictError('Administrators cannot demote their own role');
    }

    // Prevent leaving zero active administrators in the system.
    const losingAdminCapacity =
      current.role === 'ADMIN' &&
      Boolean(current.is_active) &&
      (!nextIsActive || nextRole !== 'ADMIN');

    if (losingAdminCapacity) {
      const otherAdmins = await tx.$queryRaw`
        SELECT COUNT(*) AS cnt
        FROM users
        WHERE role = 'ADMIN' AND is_active = true AND id <> ${targetUserId}
        FOR UPDATE
      `;
      if (Number(otherAdmins[0].cnt) === 0) {
        throw new ConflictError('Cannot deactivate or demote the last active administrator');
      }
    }

    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: {
        ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
        ...(data.department !== undefined ? { department: data.department } : {}),
        ...(data.role !== undefined ? { role: data.role } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {})
      },
      select: USER_PUBLIC_SELECT
    });

    const roleChanged = data.role !== undefined && data.role !== current.role;
    const deactivated = data.isActive === false && Boolean(current.is_active);

    if (deactivated || roleChanged) {
      const reason = deactivated ? 'USER_DEACTIVATED' : 'ROLE_CHANGED';
      await tx.session.updateMany({
        where: {
          userId: targetUserId,
          revokedAt: null
        },
        data: {
          revokedAt: new Date(),
          revocationReason: reason
        }
      });
    }

    if (deactivated) {
      await createAuditLog(tx, {
        actorId,
        action: 'USER_DEACTIVATED',
        entityType: 'USER',
        entityId: targetUserId,
        details: { email: current.email },
        ipAddress
      });
    } else if (data.isActive === true && !Boolean(current.is_active)) {
      await createAuditLog(tx, {
        actorId,
        action: 'USER_ACTIVATED',
        entityType: 'USER',
        entityId: targetUserId,
        details: { email: current.email },
        ipAddress
      });
    }

    if (roleChanged) {
      await createAuditLog(tx, {
        actorId,
        action: 'USER_ROLE_CHANGED',
        entityType: 'USER',
        entityId: targetUserId,
        details: { previousRole: current.role, newRole: nextRole },
        ipAddress
      });
    }

    if (!deactivated && !roleChanged && !(data.isActive === true && !Boolean(current.is_active))) {
      await createAuditLog(tx, {
        actorId,
        action: 'USER_UPDATED',
        entityType: 'USER',
        entityId: targetUserId,
        details: { updatedFields: Object.keys(data) },
        ipAddress
      });
    }

    return updated;
  });
}
