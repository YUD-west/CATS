import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { disconnectPrisma, prisma } from '../config/prisma.js';
import { createAuditLog } from '../services/auditService.js';

const DEMO_SEED_LOCK = 'cats_seed_campus';

export const DEMO_USERS = {
  ADMIN: {
    fullName: 'Woliso Demo Admin',
    email: 'demo.admin@ambou.edu.et',
    role: 'ADMIN',
    department: 'Campus Operations'
  },
  TEACHER: {
    fullName: 'Woliso Demo Teacher',
    email: 'demo.teacher@ambou.edu.et',
    role: 'TEACHER',
    department: 'Software Engineering'
  }
};

export const WOLISO_SAMPLE_CLASSROOMS = [
  {
    roomNumber: 'G-101',
    building: 'Academic Block A',
    floor: '0',
    capacity: 45,
    chairsCount: 45,
    computersCount: 6,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Teacher desktop, ceiling projector, PA speaker',
    condition: 'EXCELLENT',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: 'G-102',
    building: 'Academic Block A',
    floor: '0',
    capacity: 40,
    chairsCount: 40,
    computersCount: 2,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'HDMI/RGB podium connection',
    condition: 'GOOD',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: 'G-103',
    building: 'Academic Block A',
    floor: '0',
    capacity: 50,
    chairsCount: 50,
    computersCount: 12,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: '12 lab workstations, projector screen',
    condition: 'EXCELLENT',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: 'G-104',
    building: 'Academic Block A',
    floor: '0',
    capacity: 35,
    chairsCount: 35,
    computersCount: 0,
    hasProjector: false,
    hasBlackboard: true,
    otherEquipment: 'Electrical panel inspection pending',
    condition: 'FAIR',
    operationalStatus: 'OUT_OF_SERVICE'
  },
  {
    roomNumber: '101',
    building: 'Academic Block A',
    floor: '1',
    capacity: 48,
    chairsCount: 48,
    computersCount: 4,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Mounted projector, whiteboard',
    condition: 'GOOD',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '102',
    building: 'Academic Block A',
    floor: '1',
    capacity: 42,
    chairsCount: 42,
    computersCount: 2,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Lecture hall audio set',
    condition: 'GOOD',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '103',
    building: 'Academic Block A',
    floor: '1',
    capacity: 36,
    chairsCount: 36,
    computersCount: 8,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Networking lab benches',
    condition: 'EXCELLENT',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '104',
    building: 'Academic Block A',
    floor: '1',
    capacity: 32,
    chairsCount: 32,
    computersCount: 0,
    hasProjector: false,
    hasBlackboard: true,
    otherEquipment: null,
    condition: 'GOOD',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '201',
    building: 'Academic Block A',
    floor: '2',
    capacity: 54,
    chairsCount: 54,
    computersCount: 2,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Large lecture theatre projector',
    condition: 'EXCELLENT',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '202',
    building: 'Academic Block A',
    floor: '2',
    capacity: 40,
    chairsCount: 40,
    computersCount: 10,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: 'Embedded systems kits',
    condition: 'GOOD',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '203',
    building: 'Academic Block A',
    floor: '2',
    capacity: 38,
    chairsCount: 38,
    computersCount: 0,
    hasProjector: true,
    hasBlackboard: true,
    otherEquipment: null,
    condition: 'FAIR',
    operationalStatus: 'OPERATIONAL'
  },
  {
    roomNumber: '204',
    building: 'Academic Block A',
    floor: '2',
    capacity: 30,
    chairsCount: 30,
    computersCount: 4,
    hasProjector: false,
    hasBlackboard: true,
    otherEquipment: 'Projector lamp replacement scheduled',
    condition: 'FAIR',
    operationalStatus: 'UNDER_MAINTENANCE'
  }
];

async function upsertDemoAccount(tx, role) {
  const spec = DEMO_USERS[role];
  const existing = await tx.user.findUnique({ where: { email: spec.email } });
  if (existing) {
    return existing;
  }
  const randomPassword = crypto.randomBytes(24).toString('hex') + 'Aa1';
  const passwordHash = await bcrypt.hash(randomPassword, 10);
  return tx.user.create({
    data: {
      fullName: spec.fullName,
      email: spec.email,
      passwordHash,
      role: spec.role,
      department: spec.department,
      isActive: true
    }
  });
}

/**
 * Safely populates starter Woliso Campus showcase classrooms (and optional sample
 * reservation/maintenance/equipment activity) strictly when the classrooms table is empty.
 * Never deletes, resets, or modifies existing classroom records.
 */
export async function ensureCampusDemoData({ includeSampleActivity = false, db = prisma } = {}) {
  const existingCount = await db.classroom.count();
  if (existingCount > 0 && !includeSampleActivity) {
    return { seededClassrooms: 0 };
  }

  return db.$transaction(
    async (tx) => {
      const lockRows = await tx.$queryRaw`
        SELECT GET_LOCK(${DEMO_SEED_LOCK}, 5) AS acquired
      `;
      if (Number(lockRows?.[0]?.acquired) !== 1) {
        return { seededClassrooms: 0 };
      }

      try {
        let seededClassrooms = 0;
        const countInTx = await tx.classroom.count();
        if (countInTx === 0) {
          const created = await tx.classroom.createMany({
            data: WOLISO_SAMPLE_CLASSROOMS,
            skipDuplicates: true
          });
          seededClassrooms = created.count;
        }

        if (includeSampleActivity) {
          const demoAdmin = await upsertDemoAccount(tx, 'ADMIN');
          const demoTeacher = await upsertDemoAccount(tx, 'TEACHER');

          const room102 = await tx.classroom.findUnique({
            where: { building_roomNumber: { building: 'Academic Block A', roomNumber: '102' } }
          });
          const room204 = await tx.classroom.findUnique({
            where: { building_roomNumber: { building: 'Academic Block A', roomNumber: '204' } }
          });
          const room101 = await tx.classroom.findUnique({
            where: { building_roomNumber: { building: 'Academic Block A', roomNumber: '101' } }
          });

          const reservationCount = await tx.reservation.count();
          if (reservationCount === 0 && room102 && room102.operationalStatus === 'OPERATIONAL') {
            await tx.reservation.create({
              data: {
                classroomId: room102.id,
                teacherId: demoTeacher.id,
                activeClassroomId: room102.id,
                status: 'ACTIVE',
                notes: 'SEng-304 Web & Cloud Computing Lecture (Sample)'
              }
            });
          }

          const maintenanceCount = await tx.maintenanceRecord.count();
          if (maintenanceCount === 0 && room204) {
            await tx.maintenanceRecord.create({
              data: {
                classroomId: room204.id,
                reportedById: demoAdmin.id,
                assignedTo: 'Campus AV & Electrical Team',
                title: 'Projector lamp replacement',
                description: 'Projector power ballast and lamp assembly under inspection.',
                status: 'IN_PROGRESS',
                isBlocking: true
              }
            });
          }

          const reportCount = await tx.equipmentReport.count();
          if (reportCount === 0 && room101) {
            await tx.equipmentReport.create({
              data: {
                classroomId: room101.id,
                reportedById: demoTeacher.id,
                equipmentItem: 'RGB / HDMI Podium Cable',
                issueType: 'MALFUNCTIONING',
                description: 'Loose VGA/RGB connector flickers unless firmly seated.',
                status: 'OPEN'
              }
            });
          }

          if (seededClassrooms > 0) {
            await createAuditLog(tx, {
              actorId: demoAdmin.id,
              action: 'DEMO_CAMPUS_SEEDED',
              entityType: 'CLASSROOM',
              details: { seededClassrooms }
            });
          }
        }

        return { seededClassrooms };
      } finally {
        await tx.$queryRaw`SELECT RELEASE_LOCK(${DEMO_SEED_LOCK})`;
      }
    },
    { timeout: 15000 }
  );
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const withActivity = process.argv.includes('--with-activity');
  ensureCampusDemoData({ includeSampleActivity: withActivity })
    .then((res) => {
      console.log(`Campus showcase seed finished: ${res.seededClassrooms} classroom(s) created.`);
    })
    .catch((err) => {
      console.error(`Campus showcase seed failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectPrisma();
    });
}
