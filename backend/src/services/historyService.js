import { prisma } from '../config/prisma.js';

export async function getReservationHistory({ actor, filters }) {
  const { classroomId, teacherId, status, page = 1, limit = 25 } = filters;

  const where = {};
  if (actor.role === 'TEACHER') {
    where.teacherId = actor.id;
  } else if (teacherId !== undefined) {
    where.teacherId = teacherId;
  }
  if (classroomId !== undefined) where.classroomId = classroomId;
  if (status) where.status = status;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.reservation.findMany({
      where,
      orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        classroom: {
          select: { id: true, building: true, roomNumber: true, operationalStatus: true }
        },
        teacher: {
          select: { id: true, fullName: true, email: true, department: true }
        },
        intervenedBy: {
          select: { id: true, fullName: true, email: true }
        }
      }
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
