import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import {
  assertConnectedToCatsTest,
  bootstrapInitialAdmin,
  disconnectPrisma,
  prisma,
  resetTestDatabase
} from './testHelper.js';

beforeEach(async () => {
  await resetTestDatabase();
});

after(async () => {
  await disconnectPrisma();
});

test('connects exclusively to cats_test and all 7 tables use InnoDB', async () => {
  await assertConnectedToCatsTest();

  const tables = await prisma.$queryRaw`
    SELECT TABLE_NAME, ENGINE
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = 'cats_test'
      AND TABLE_NAME <> '_prisma_migrations'
    ORDER BY TABLE_NAME
  `;

  const expected = [
    'audit_logs',
    'classrooms',
    'equipment_reports',
    'maintenance_records',
    'reservations',
    'sessions',
    'users'
  ];

  assert.deepEqual(
    tables.map((t) => t.TABLE_NAME),
    expected
  );
  for (const t of tables) {
    assert.equal(t.ENGINE, 'InnoDB', `Expected InnoDB on ${t.TABLE_NAME}`);
  }
});

test('MySQL CHECK constraint and FK reject invalid reservation states', async () => {
  const teacher = await prisma.user.create({
    data: {
      fullName: 'Dr. Ada Teacher',
      email: 'ada@university.edu',
      passwordHash: 'hash',
      role: 'TEACHER'
    }
  });
  const room1 = await prisma.classroom.create({
    data: {
      roomNumber: '101',
      building: 'Block A',
      capacity: 50,
      chairsCount: 50
    }
  });
  const room2 = await prisma.classroom.create({
    data: {
      roomNumber: '102',
      building: 'Block A',
      capacity: 40,
      chairsCount: 40
    }
  });

  // 1. ACTIVE with active_classroom_id = NULL -> rejected by CHECK (3819)
  await assert.rejects(
    () =>
      prisma.$executeRaw`
        INSERT INTO reservations (classroom_id, teacher_id, active_classroom_id, status, updated_at)
        VALUES (${room1.id}, ${teacher.id}, NULL, 'ACTIVE', NOW())
      `,
    /3819|chk_reservations_active_classroom/
  );

  // 2. ACTIVE with mismatched active_classroom_id -> rejected by CHECK (3819)
  await assert.rejects(
    () =>
      prisma.$executeRaw`
        INSERT INTO reservations (classroom_id, teacher_id, active_classroom_id, status, updated_at)
        VALUES (${room1.id}, ${teacher.id}, ${room2.id}, 'ACTIVE', NOW())
      `,
    /3819|chk_reservations_active_classroom/
  );

  // 3. RELEASED with non-NULL active_classroom_id -> rejected by CHECK (3819)
  await assert.rejects(
    () =>
      prisma.$executeRaw`
        INSERT INTO reservations (classroom_id, teacher_id, active_classroom_id, status, updated_at)
        VALUES (${room1.id}, ${teacher.id}, ${room1.id}, 'RELEASED', NOW())
      `,
    /3819|chk_reservations_active_classroom/
  );

  // 4. CANCELLED with non-NULL active_classroom_id -> rejected by CHECK (3819)
  await assert.rejects(
    () =>
      prisma.$executeRaw`
        INSERT INTO reservations (classroom_id, teacher_id, active_classroom_id, status, updated_at)
        VALUES (${room1.id}, ${teacher.id}, ${room1.id}, 'CANCELLED', NOW())
      `,
    /3819|chk_reservations_active_classroom/
  );

  // 5. Non-existent active_classroom_id -> rejected
  await assert.rejects(
    () =>
      prisma.$executeRaw`
        INSERT INTO reservations (classroom_id, teacher_id, active_classroom_id, status, updated_at)
        VALUES (${room1.id}, ${teacher.id}, 999999, 'ACTIVE', NOW())
      `
  );
});

test('bootstrapInitialAdmin enforces single-connection advisory lock and one-time creation', async () => {
  const results = await Promise.allSettled([
    bootstrapInitialAdmin({
      fullName: 'First Admin',
      email: 'admin1@university.edu',
      password: 'StrongPassword123'
    }),
    bootstrapInitialAdmin({
      fullName: 'Second Admin',
      email: 'admin2@university.edu',
      password: 'StrongPassword123'
    })
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason.message, /already exists/);

  const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
  assert.equal(adminCount, 1);

  const bootstrapAudit = await prisma.auditLog.findFirst({
    where: { action: 'BOOTSTRAP_ADMIN_CREATED' }
  });
  assert.ok(bootstrapAudit);
});
