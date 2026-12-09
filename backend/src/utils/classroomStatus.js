export function computeClassroomStatus(operationalStatus, hasActiveReservation) {
  if (operationalStatus === 'OUT_OF_SERVICE') {
    return 'OUT_OF_SERVICE';
  }
  if (operationalStatus === 'UNDER_MAINTENANCE') {
    return 'UNDER_MAINTENANCE';
  }
  if (hasActiveReservation) {
    return 'RESERVED';
  }
  return 'AVAILABLE';
}

export function formatClassroom(classroom) {
  const activeRes = classroom.activeReservation ?? null;
  const hasActiveReservation = Boolean(activeRes);
  const computedStatus = computeClassroomStatus(
    classroom.operationalStatus,
    hasActiveReservation
  );

  return {
    id: classroom.id,
    roomNumber: classroom.roomNumber,
    building: classroom.building,
    floor: classroom.floor,
    capacity: classroom.capacity,
    chairsCount: classroom.chairsCount,
    computersCount: classroom.computersCount,
    hasProjector: classroom.hasProjector,
    hasBlackboard: classroom.hasBlackboard,
    otherEquipment: classroom.otherEquipment,
    condition: classroom.condition,
    operationalStatus: classroom.operationalStatus,
    computedStatus,
    hasActiveReservation,
    activeReservationAlert:
      hasActiveReservation && classroom.operationalStatus !== 'OPERATIONAL',
    activeReservation: activeRes
      ? {
          id: activeRes.id,
          teacherId: activeRes.teacherId,
          reservedAt: activeRes.reservedAt,
          teacher: activeRes.teacher
            ? {
                id: activeRes.teacher.id,
                fullName: activeRes.teacher.fullName,
                email: activeRes.teacher.email,
                department: activeRes.teacher.department
              }
            : undefined
        }
      : null,
    createdAt: classroom.createdAt,
    updatedAt: classroom.updatedAt
  };
}

/**
 * Formats a classroom for unauthenticated public browsing without exposing
 * teacher identities, reservation notes, or internal maintenance records.
 */
export function formatPublicClassroom(classroom) {
  const hasActiveReservation = Boolean(classroom.activeReservation);
  const computedStatus = computeClassroomStatus(
    classroom.operationalStatus,
    hasActiveReservation
  );

  return {
    id: classroom.id,
    roomNumber: classroom.roomNumber,
    building: classroom.building,
    floor: classroom.floor,
    capacity: classroom.capacity,
    chairsCount: classroom.chairsCount,
    computersCount: classroom.computersCount,
    hasProjector: classroom.hasProjector,
    hasBlackboard: classroom.hasBlackboard,
    otherEquipment: classroom.otherEquipment,
    condition: classroom.condition,
    operationalStatus: classroom.operationalStatus,
    computedStatus
  };
}
