import { prisma } from '../config/prisma.js';
import { computeClassroomStatus } from '../utils/classroomStatus.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

const RESERVATION_INCLUDE = {
  classroom: {
    select: {
      id: true,
      building: true,
      roomNumber: true,
      floor: true,
      operationalStatus: true
    }
  },
  teacher: {
    select: { id: true, fullName: true, email: true, department: true }
  },
  intervenedBy: {
    select: { id: true, fullName: true, email: true }
  }
};

export async function createReservation({ teacherId, classroomId, notes = null, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    // Canonical lock #1: lock target classroom row.
    const rooms = await tx.$queryRaw`
      SELECT id, operational_status
      FROM classrooms
      WHERE id = ${classroomId}
      FOR UPDATE
    `;

    if (rooms.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    const operationalStatus = rooms[0].operational_status;
    if (operationalStatus !== 'OPERATIONAL') {
      throw new ConflictError(
        `Classroom is currently ${operationalStatus} and cannot receive new reservations`
      );
    }

    // Canonical lock #2: check/lock any active reservation for this classroom.
    const activeRows = await tx.$queryRaw`
      SELECT id
      FROM reservations
      WHERE classroom_id = ${classroomId} AND status = 'ACTIVE'
      FOR UPDATE
    `;

    if (activeRows.length > 0) {
      throw new ConflictError('Classroom is already reserved');
    }

    const reservation = await tx.reservation.create({
      data: {
        classroomId,
        teacherId,
        activeClassroomId: classroomId,
        status: 'ACTIVE',
        notes: notes ?? null
      },
      include: RESERVATION_INCLUDE
    });

    await createAuditLog(tx, {
      actorId: teacherId,
      classroomId,
      action: 'RESERVATION_CREATED',
      entityType: 'RESERVATION',
      entityId: reservation.id,
      details: { teacherId, notes: reservation.notes },
      ipAddress
    });

    return {
      ...reservation,
      classroomComputedStatus: computeClassroomStatus(
        reservation.classroom.operationalStatus,
        true
      )
    };
  });
}

export async function releaseReservation({ actorUserId, reservationId, ipAddress }) {
  // Step 1: Read the reservation's classroomId before acquiring canonical locks.
  const target = await prisma.reservation.findUnique({
    where: { id: reservationId },
    select: { id: true, classroomId: true }
  });

  if (!target) {
    throw new NotFoundError('Reservation not found');
  }

  return prisma.$transaction(async (tx) => {
    // Step 2: Lock classroom row first.
    const rooms = await tx.$queryRaw`
      SELECT id, operational_status
      FROM classrooms
      WHERE id = ${target.classroomId}
      FOR UPDATE
    `;
    if (rooms.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    // Step 3: Lock reservation row.
    const reservations = await tx.$queryRaw`
      SELECT id, classroom_id, teacher_id, status
      FROM reservations
      WHERE id = ${reservationId}
      FOR UPDATE
    `;
    if (reservations.length === 0) {
      throw new NotFoundError('Reservation not found');
    }

    const lockedRes = reservations[0];

    // Step 4: Revalidate ownership and status on locked rows.
    if (lockedRes.classroom_id !== rooms[0].id) {
      throw new ConflictError('Reservation classroom mismatch detected');
    }
    if (lockedRes.teacher_id !== actorUserId) {
      throw new ForbiddenError('You can only release your own reservations');
    }
    if (lockedRes.status !== 'ACTIVE') {
      throw new ConflictError(`Reservation is already ${lockedRes.status}`);
    }

    // Step 5: Perform atomic release without overriding classroom operational_status.
    const updated = await tx.reservation.update({
      where: { id: reservationId },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        activeClassroomId: null
      },
      include: RESERVATION_INCLUDE
    });

    // Step 6: Write audit record.
    await createAuditLog(tx, {
      actorId: actorUserId,
      classroomId: target.classroomId,
      action: 'RESERVATION_RELEASED',
      entityType: 'RESERVATION',
      entityId: reservationId,
      details: {
        classroomOperationalStatus: rooms[0].operational_status
      },
      ipAddress
    });

    // Step 7: Commit on return.
    return {
      ...updated,
      classroomComputedStatus: computeClassroomStatus(
        updated.classroom.operationalStatus,
        false
      )
    };
  });
}

export async function interveneReservation({ adminUserId, reservationId, reason, ipAddress }) {
  // Step 1: Read the reservation's classroomId before acquiring canonical locks.
  const target = await prisma.reservation.findUnique({
    where: { id: reservationId },
    select: { id: true, classroomId: true }
  });

  if (!target) {
    throw new NotFoundError('Reservation not found');
  }

  return prisma.$transaction(async (tx) => {
    // Step 2: Lock classroom row first.
    const rooms = await tx.$queryRaw`
      SELECT id, operational_status
      FROM classrooms
      WHERE id = ${target.classroomId}
      FOR UPDATE
    `;
    if (rooms.length === 0) {
      throw new NotFoundError('Classroom not found');
    }

    // Step 3: Lock reservation row.
    const reservations = await tx.$queryRaw`
      SELECT id, classroom_id, teacher_id, status
      FROM reservations
      WHERE id = ${reservationId}
      FOR UPDATE
    `;
    if (reservations.length === 0) {
      throw new NotFoundError('Reservation not found');
    }

    const lockedRes = reservations[0];

    // Step 4: Revalidate status on locked row.
    if (lockedRes.classroom_id !== rooms[0].id) {
      throw new ConflictError('Reservation classroom mismatch detected');
    }
    if (lockedRes.status !== 'ACTIVE') {
      throw new ConflictError(`Reservation is already ${lockedRes.status}`);
    }

    // Step 5: Perform administrative cancellation preserving full history.
    const updated = await tx.reservation.update({
      where: { id: reservationId },
      data: {
        status: 'CANCELLED',
        releasedAt: new Date(),
        activeClassroomId: null,
        interventionReason: reason,
        intervenedById: adminUserId
      },
      include: RESERVATION_INCLUDE
    });

    // Step 6: Write audit record.
    await createAuditLog(tx, {
      actorId: adminUserId,
      classroomId: target.classroomId,
      action: 'RESERVATION_ADMIN_INTERVENED',
      entityType: 'RESERVATION',
      entityId: reservationId,
      details: {
        teacherId: lockedRes.teacher_id,
        reason,
        classroomOperationalStatus: rooms[0].operational_status
      },
      ipAddress
    });

    // Step 7: Commit on return.
    return {
      ...updated,
      classroomComputedStatus: computeClassroomStatus(
        updated.classroom.operationalStatus,
        false
      )
    };
  });
}

export async function listReservations({ actor, filters }) {
  const { status, classroomId, teacherId, page = 1, limit = 25 } = filters;

  const where = {};
  if (actor.role === 'TEACHER') {
    where.teacherId = actor.id;
  } else if (teacherId !== undefined) {
    where.teacherId = teacherId;
  }

  if (status) where.status = status;
  if (classroomId !== undefined) where.classroomId = classroomId;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.reservation.findMany({
      where,
      include: RESERVATION_INCLUDE,
      orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit
    }),
    prisma.reservation.count({ where })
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

export async function getReservationById({ actor, reservationId }) {
  const reservation = await prisma.reservation.findUnique({
    where: { id: reservationId },
    include: RESERVATION_INCLUDE
  });

  if (!reservation) {
    throw new NotFoundError('Reservation not found');
  }

  if (actor.role === 'TEACHER' && reservation.teacherId !== actor.id) {
    throw new ForbiddenError('You can only inspect your own reservations');
  }

  return reservation;
}
