import { prisma } from '../config/prisma.js';

export async function getDashboardSummary(actor) {
  const [
    totalClassrooms,
    availableClassrooms,
    reservedClassrooms,
    underMaintenanceClassrooms,
    outOfServiceClassrooms
  ] = await Promise.all([
    prisma.classroom.count(),
    prisma.classroom.count({
      where: { operationalStatus: 'OPERATIONAL', activeReservation: { is: null } }
    }),
    prisma.classroom.count({
      where: { operationalStatus: 'OPERATIONAL', activeReservation: { isNot: null } }
    }),
    prisma.classroom.count({ where: { operationalStatus: 'UNDER_MAINTENANCE' } }),
    prisma.classroom.count({ where: { operationalStatus: 'OUT_OF_SERVICE' } })
  ]);

  if (actor.role === 'ADMIN') {
    const [
      activeReservationsCount,
      recentReservations,
      recentMaintenanceReports,
      recentEquipmentReports
    ] = await Promise.all([
      prisma.reservation.count({ where: { status: 'ACTIVE' } }),
      prisma.reservation.findMany({
        take: 5,
        orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }],
        include: {
          classroom: { select: { id: true, building: true, roomNumber: true } },
          teacher: { select: { id: true, fullName: true, email: true } }
        }
      }),
      prisma.maintenanceRecord.findMany({
        take: 5,
        orderBy: [{ reportedAt: 'desc' }, { id: 'desc' }],
        include: {
          classroom: { select: { id: true, building: true, roomNumber: true } },
          reportedBy: { select: { id: true, fullName: true } }
        }
      }),
      prisma.equipmentReport.findMany({
        take: 5,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          classroom: { select: { id: true, building: true, roomNumber: true } },
          reportedBy: { select: { id: true, fullName: true } }
        }
      })
    ]);

    return {
      role: 'ADMIN',
      stats: {
        totalClassrooms,
        availableClassrooms,
        reservedClassrooms,
        underMaintenanceClassrooms,
        outOfServiceClassrooms,
        activeReservations: activeReservationsCount
      },
      recentReservations,
      recentMaintenanceReports,
      recentEquipmentReports
    };
  }

  // TEACHER dashboard: live counts scoped to own reservations and reports.
  const [myActiveReservationsCount, myHistoryCount, myActiveReservations, myRecentHistory] =
    await Promise.all([
      prisma.reservation.count({ where: { teacherId: actor.id, status: 'ACTIVE' } }),
      prisma.reservation.count({
        where: { teacherId: actor.id, status: { in: ['RELEASED', 'CANCELLED'] } }
      }),
      prisma.reservation.findMany({
        where: { teacherId: actor.id, status: 'ACTIVE' },
        orderBy: [{ reservedAt: 'desc' }],
        include: {
          classroom: {
            select: {
              id: true,
              building: true,
              roomNumber: true,
              floor: true,
              operationalStatus: true
            }
          }
        }
      }),
      prisma.reservation.findMany({
        where: { teacherId: actor.id },
        take: 5,
        orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }],
        include: {
          classroom: { select: { id: true, building: true, roomNumber: true } }
        }
      })
    ]);

  return {
    role: 'TEACHER',
    stats: {
      availableClassrooms,
      myActiveReservations: myActiveReservationsCount,
      myReservationHistory: myHistoryCount
    },
    myActiveReservations,
    recentActivity: myRecentHistory
  };
}
