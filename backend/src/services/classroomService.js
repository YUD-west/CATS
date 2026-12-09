import { prisma } from '../config/prisma.js';
import { formatClassroom, formatPublicClassroom } from '../utils/classroomStatus.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

const CLASSROOM_INCLUDE = {
  activeReservation: {
    include: {
      teacher: {
        select: { id: true, fullName: true, email: true, department: true }
      }
    }
  }
};

function buildClassroomWhere(filters) {
  const {
    building,
    roomNumber,
    status,
    minCapacity,
    minChairs,
    minComputers,
    hasProjector,
    hasBlackboard,
    condition
  } = filters;

  const where = {};
  if (building) where.building = { contains: building };
  if (roomNumber) where.roomNumber = { contains: roomNumber };
  if (minCapacity !== undefined) where.capacity = { gte: minCapacity };
  if (minChairs !== undefined) where.chairsCount = { gte: minChairs };
  if (minComputers !== undefined) where.computersCount = { gte: minComputers };
  if (hasProjector !== undefined) where.hasProjector = hasProjector;
  if (hasBlackboard !== undefined) where.hasBlackboard = hasBlackboard;
  if (condition) where.condition = condition;

  if (status === 'OUT_OF_SERVICE') {
    where.operationalStatus = 'OUT_OF_SERVICE';
  } else if (status === 'UNDER_MAINTENANCE') {
    where.operationalStatus = 'UNDER_MAINTENANCE';
  } else if (status === 'RESERVED') {
    where.operationalStatus = 'OPERATIONAL';
    where.activeReservation = { isNot: null };
  } else if (status === 'AVAILABLE') {
    where.operationalStatus = 'OPERATIONAL';
    where.activeReservation = { is: null };
  }

  return where;
}

export async function listClassrooms(filters) {
  const { page = 1, limit = 25 } = filters;
  const where = buildClassroomWhere(filters);

  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    prisma.classroom.findMany({
      where,
      include: CLASSROOM_INCLUDE,
      orderBy: [{ building: 'asc' }, { roomNumber: 'asc' }],
      skip,
      take: limit
    }),
    prisma.classroom.count({ where })
  ]);

  return {
    items: rows.map(formatClassroom),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

export async function listPublicClassrooms(filters) {
  const { page = 1, limit = 25 } = filters;
  const where = buildClassroomWhere(filters);
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.classroom.findMany({
      where,
      include: {
        activeReservation: { select: { id: true } }
      },
      orderBy: [{ building: 'asc' }, { roomNumber: 'asc' }],
      skip,
      take: limit
    }),
    prisma.classroom.count({ where })
  ]);

  return {
    items: rows.map(formatPublicClassroom),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

export async function getPublicClassroomById(classroomId) {
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    include: {
      activeReservation: { select: { id: true } }
    }
  });

  if (!classroom) {
    throw new NotFoundError('Classroom not found');
  }

  return formatPublicClassroom(classroom);
}

export async function getClassroomById(classroomId) {
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    include: {
      ...CLASSROOM_INCLUDE,
      maintenanceRecords: {
        where: { status: { in: ['REPORTED', 'IN_PROGRESS'] } },
        orderBy: { reportedAt: 'desc' }
      },
      equipmentReports: {
        where: { status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  if (!classroom) {
    throw new NotFoundError('Classroom not found');
  }

  return {
    ...formatClassroom(classroom),
    openMaintenanceRecords: classroom.maintenanceRecords,
    openEquipmentReports: classroom.equipmentReports
  };
}

export async function createClassroom({ actorId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    const classroom = await tx.classroom.create({
      data: {
        roomNumber: data.roomNumber,
        building: data.building,
        floor: data.floor ?? null,
        capacity: data.capacity,
        chairsCount: data.chairsCount,
        computersCount: data.computersCount ?? 0,
        hasProjector: data.hasProjector ?? false,
        hasBlackboard: data.hasBlackboard ?? true,
        otherEquipment: data.otherEquipment ?? null,
        condition: data.condition ?? 'GOOD',
        operationalStatus: 'OPERATIONAL'
      },
      include: CLASSROOM_INCLUDE
    });

    await createAuditLog(tx, {
      actorId,
      classroomId: classroom.id,
      action: 'CLASSROOM_CREATED',
      entityType: 'CLASSROOM',
      entityId: classroom.id,
      details: { building: classroom.building, roomNumber: classroom.roomNumber },
      ipAddress
    });

    return formatClassroom(classroom);
  });
}

export async function updateClassroom({ actorId, classroomId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`
      SELECT id FROM classrooms WHERE id = ${classroomId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const updated = await tx.classroom.update({
      where: { id: classroomId },
      data,
      include: CLASSROOM_INCLUDE
    });

    await createAuditLog(tx, {
      actorId,
      classroomId: updated.id,
      action: 'CLASSROOM_UPDATED',
      entityType: 'CLASSROOM',
      entityId: updated.id,
      details: { updatedFields: Object.keys(data) },
      ipAddress
    });

    return formatClassroom(updated);
  });
}

export async function updateClassroomStatus({
  actorId,
  classroomId,
  operationalStatus,
  reason = null,
  ipAddress
}) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`
      SELECT id, operational_status FROM classrooms WHERE id = ${classroomId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const previousStatus = locked[0].operational_status;

    if (operationalStatus === 'OPERATIONAL') {
      const blockingRows = await tx.$queryRaw`
        SELECT COUNT(*) AS cnt
        FROM maintenance_records
        WHERE classroom_id = ${classroomId}
          AND is_blocking = true
          AND status IN ('REPORTED', 'IN_PROGRESS')
      `;
      if (Number(blockingRows[0].cnt) > 0) {
        throw new ConflictError(
          'Cannot restore classroom to OPERATIONAL while unresolved blocking maintenance records remain'
        );
      }
    }

    const updated = await tx.classroom.update({
      where: { id: classroomId },
      data: { operationalStatus },
      include: CLASSROOM_INCLUDE
    });

    await createAuditLog(tx, {
      actorId,
      classroomId: updated.id,
      action: 'CLASSROOM_STATUS_CHANGED',
      entityType: 'CLASSROOM',
      entityId: updated.id,
      details: {
        previousStatus,
        newStatus: operationalStatus,
        reason: reason ?? null,
        activeReservationPreserved: Boolean(updated.activeReservation)
      },
      ipAddress
    });

    return formatClassroom(updated);
  });
}

export async function deleteClassroom({ actorId, classroomId, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`
      SELECT id, building, room_number FROM classrooms WHERE id = ${classroomId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const [reservationCount, maintenanceCount, reportCount] = await Promise.all([
      tx.reservation.count({ where: { classroomId } }),
      tx.maintenanceRecord.count({ where: { classroomId } }),
      tx.equipmentReport.count({ where: { classroomId } })
    ]);

    if (reservationCount > 0 || maintenanceCount > 0 || reportCount > 0) {
      throw new ConflictError(
        'Cannot delete classroom because reservation, maintenance, or equipment history exists. Mark it OUT_OF_SERVICE instead.'
      );
    }

    await createAuditLog(tx, {
      actorId,
      classroomId: null,
      action: 'CLASSROOM_DELETED',
      entityType: 'CLASSROOM',
      entityId: classroomId,
      details: {
        building: locked[0].building,
        roomNumber: locked[0].room_number
      },
      ipAddress
    });

    await tx.classroom.delete({
      where: { id: classroomId }
    });

    return { deletedId: classroomId };
  });
}
