import { prisma } from '../config/prisma.js';
import { NotFoundError } from '../utils/errors.js';
import { createAuditLog } from './auditService.js';

const REPORT_INCLUDE = {
  classroom: {
    select: { id: true, building: true, roomNumber: true, operationalStatus: true }
  },
  reportedBy: {
    select: { id: true, fullName: true, email: true, role: true }
  },
  reviewedBy: {
    select: { id: true, fullName: true, email: true }
  }
};

export async function listEquipmentReports({ actor, filters }) {
  const { classroomId, status, page = 1, limit = 25 } = filters;

  const where = {};
  if (actor.role === 'TEACHER') {
    where.reportedById = actor.id;
  }
  if (classroomId !== undefined) where.classroomId = classroomId;
  if (status) where.status = status;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.equipmentReport.findMany({
      where,
      include: REPORT_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit
    }),
    prisma.equipmentReport.count({ where })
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

export async function createEquipmentReport({ actorId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    const classroom = await tx.classroom.findUnique({
      where: { id: data.classroomId },
      select: { id: true, operationalStatus: true }
    });
    if (!classroom) {
      throw new NotFoundError('Classroom not found');
    }

    // Reporting missing/damaged equipment never automatically alters classroom availability.
    const report = await tx.equipmentReport.create({
      data: {
        classroomId: data.classroomId,
        reportedById: actorId,
        equipmentItem: data.equipmentItem,
        issueType: data.issueType,
        description: data.description,
        status: 'OPEN'
      },
      include: REPORT_INCLUDE
    });

    await createAuditLog(tx, {
      actorId,
      classroomId: data.classroomId,
      action: 'EQUIPMENT_REPORT_CREATED',
      entityType: 'EQUIPMENT_REPORT',
      entityId: report.id,
      details: {
        equipmentItem: report.equipmentItem,
        issueType: report.issueType
      },
      ipAddress
    });

    return report;
  });
}

export async function updateEquipmentReport({ adminId, reportId, data, ipAddress }) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.equipmentReport.findUnique({
      where: { id: reportId }
    });
    if (!existing) {
      throw new NotFoundError('Equipment report not found');
    }

    const updated = await tx.equipmentReport.update({
      where: { id: reportId },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.adminNotes !== undefined ? { adminNotes: data.adminNotes } : {}),
        reviewedById: adminId,
        reviewedAt: new Date()
      },
      include: REPORT_INCLUDE
    });

    await createAuditLog(tx, {
      actorId: adminId,
      classroomId: updated.classroomId,
      action: 'EQUIPMENT_REPORT_UPDATED',
      entityType: 'EQUIPMENT_REPORT',
      entityId: updated.id,
      details: {
        previousStatus: existing.status,
        newStatus: updated.status
      },
      ipAddress
    });

    return updated;
  });
}
