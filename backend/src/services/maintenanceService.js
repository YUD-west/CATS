import { prisma } from '../config/prisma.js';
import { NotFoundError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

const MAINTENANCE_INCLUDE = {
  classroom: {
    select: {
      id: true,
      building: true,
      roomNumber: true,
      operationalStatus: true
    }
  },
  reportedBy: {
    select: { id: true, fullName: true, email: true }
  }
};

export async function listMaintenanceRecords(filters) {
  const { classroomId, status, isBlocking, page = 1, limit = 25 } = filters;

  const where = {};
  if (classroomId !== undefined) where.classroomId = classroomId;
  if (status) where.status = status;
  if (isBlocking !== undefined) where.isBlocking = isBlocking;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.maintenanceRecord.findMany({
      where,
      include: MAINTENANCE_INCLUDE,
      orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit
    }),
    prisma.maintenanceRecord.count({ where })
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

export async function createMaintenanceRecord({ adminId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    // Lock classroom row first.
    const rooms = await tx.$queryRaw`
      SELECT id, operational_status
      FROM classrooms
      WHERE id = ${data.classroomId}
      FOR UPDATE
    `;
    if (rooms.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const currentOpStatus = rooms[0].operational_status;

    // Check for any active reservation and preserve it without deleting/releasing.
    const activeReservations = await tx.$queryRaw`
      SELECT id
      FROM reservations
      WHERE classroom_id = ${data.classroomId} AND status = 'ACTIVE'
      FOR UPDATE
    `;
    const flaggedDuringActiveReservation = activeReservations.length > 0;

    const isBlocking = data.isBlocking ?? true;

    const record = await tx.maintenanceRecord.create({
      data: {
        classroomId: data.classroomId,
        reportedById: adminId,
        assignedTo: data.assignedTo ?? null,
        title: data.title,
        description: data.description,
        status: data.status ?? 'REPORTED',
        isBlocking,
        flaggedDuringActiveReservation
      },
      include: MAINTENANCE_INCLUDE
    });

    // Blocking maintenance puts OPERATIONAL classrooms UNDER_MAINTENANCE,
    // while never downgrading OUT_OF_SERVICE classrooms.
    let statusChangedToMaintenance = false;
    if (isBlocking && currentOpStatus === 'OPERATIONAL') {
      await tx.classroom.update({
        where: { id: data.classroomId },
        data: { operationalStatus: 'UNDER_MAINTENANCE' }
      });
      statusChangedToMaintenance = true;
      record.classroom.operationalStatus = 'UNDER_MAINTENANCE';

      await createAuditLog(tx, {
        actorId: adminId,
        classroomId: data.classroomId,
        action: 'CLASSROOM_STATUS_CHANGED',
        entityType: 'CLASSROOM',
        entityId: data.classroomId,
        details: {
          previousStatus: currentOpStatus,
          newStatus: 'UNDER_MAINTENANCE',
          reason: `Blocking maintenance #${record.id}: ${record.title}`,
          activeReservationPreserved: flaggedDuringActiveReservation
        },
        ipAddress
      });
    }

    await createAuditLog(tx, {
      actorId: adminId,
      classroomId: data.classroomId,
      action: 'MAINTENANCE_CREATED',
      entityType: 'MAINTENANCE',
      entityId: record.id,
      details: {
        title: record.title,
        status: record.status,
        isBlocking,
        flaggedDuringActiveReservation,
        classroomTransitionedToMaintenance: statusChangedToMaintenance
      },
      ipAddress
    });

    return record;
  });
}

export async function updateMaintenanceRecord({ adminId, maintenanceId, data, ipAddress }) {
  const existing = await prisma.maintenanceRecord.findUnique({
    where: { id: maintenanceId },
    select: { id: true, classroomId: true }
  });
  if (!existing) {
    throw new NotFoundError('Maintenance record not found');
  }

  return prisma.$transaction(async (tx) => {
    const rooms = await tx.$queryRaw`
      SELECT id, operational_status
      FROM classrooms
      WHERE id = ${existing.classroomId}
      FOR UPDATE
    `;
    if (rooms.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const lockedRows = await tx.$queryRaw`
      SELECT id, status, is_blocking
      FROM maintenance_records
      WHERE id = ${maintenanceId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) {
      throw new NotFoundError('Maintenance record not found');
    }

    const prev = lockedRows[0];
    const prevIsBlocking = Boolean(prev.is_blocking);
    const nextStatus = data.status ?? prev.status;
    const nextIsBlocking = data.isBlocking !== undefined ? data.isBlocking : prevIsBlocking;

    const updatePayload = {};
    if (data.status !== undefined) {
      updatePayload.status = data.status;
      updatePayload.resolvedAt = data.status === 'RESOLVED' ? new Date() : null;
    }
    if (data.assignedTo !== undefined) updatePayload.assignedTo = data.assignedTo;
    if (data.resolutionNotes !== undefined) updatePayload.resolutionNotes = data.resolutionNotes;
    if (data.isBlocking !== undefined) updatePayload.isBlocking = data.isBlocking;

    // Resolving or unblocking NEVER automatically restores classroom operationalStatus.
    const updated = await tx.maintenanceRecord.update({
      where: { id: maintenanceId },
      data: updatePayload,
      include: MAINTENANCE_INCLUDE
    });

    const isBlockingChanged =
      data.isBlocking !== undefined && data.isBlocking !== prevIsBlocking;

    if (isBlockingChanged) {
      await createAuditLog(tx, {
        actorId: adminId,
        classroomId: existing.classroomId,
        action: 'MAINTENANCE_BLOCKING_CHANGED',
        entityType: 'MAINTENANCE',
        entityId: maintenanceId,
        details: {
          previousIsBlocking: prevIsBlocking,
          newIsBlocking: nextIsBlocking,
          reason: data.reason ?? null
        },
        ipAddress
      });

      if (
        nextIsBlocking === true &&
        nextStatus !== 'RESOLVED' &&
        rooms[0].operational_status === 'OPERATIONAL'
      ) {
        await tx.classroom.update({
          where: { id: existing.classroomId },
          data: { operationalStatus: 'UNDER_MAINTENANCE' }
        });
        updated.classroom.operationalStatus = 'UNDER_MAINTENANCE';

        await createAuditLog(tx, {
          actorId: adminId,
          classroomId: existing.classroomId,
          action: 'CLASSROOM_STATUS_CHANGED',
          entityType: 'CLASSROOM',
          entityId: existing.classroomId,
          details: {
            previousStatus: 'OPERATIONAL',
            newStatus: 'UNDER_MAINTENANCE',
            reason: `Maintenance #${maintenanceId} marked blocking`
          },
          ipAddress
        });
      }
    }

    await createAuditLog(tx, {
      actorId: adminId,
      classroomId: existing.classroomId,
      action: 'MAINTENANCE_UPDATED',
      entityType: 'MAINTENANCE',
      entityId: maintenanceId,
      details: {
        previousStatus: prev.status,
        newStatus: nextStatus,
        isBlocking: nextIsBlocking,
        resolutionNotes: updated.resolutionNotes
      },
      ipAddress
    });

    return updated;
  });
}
