import { prisma } from '../config/prisma.js';

/**
 * Append-only audit log writer.
 * Application code never updates or deletes audit_logs records.
 */
export async function createAuditLog(
  db,
  { actorId = null, classroomId = null, action, entityType, entityId = null, details = null, ipAddress = null }
) {
  return db.auditLog.create({
    data: {
      actorId,
      classroomId,
      action,
      entityType,
      entityId,
      details: details ?? undefined,
      ipAddress
    }
  });
}

export async function listAuditLogs(filters) {
  const { classroomId, entityType, action, actorId, from, to, page = 1, limit = 25 } = filters;

  const where = {};
  if (classroomId !== undefined) where.classroomId = classroomId;
  if (entityType) where.entityType = entityType;
  if (action) where.action = action;
  if (actorId !== undefined) where.actorId = actorId;
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {})
    };
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        actor: {
          select: { id: true, fullName: true, email: true, role: true }
        },
        classroom: {
          select: { id: true, building: true, roomNumber: true }
        }
      }
    }),
    prisma.auditLog.count({ where })
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}
