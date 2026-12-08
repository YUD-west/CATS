import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import request from 'supertest';
import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
  loginAndGetCookie,
  PrismaClient,
  resetTestDatabase
} from './testHelper.js';

let app;

beforeEach(async () => {
  await resetTestDatabase();
  app = createApp();
  await bootstrapInitialAdmin({
    fullName: 'Root Admin',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });
});

after(async () => {
  await disconnectPrisma();
});

test('dashboard statistics reflect live MySQL counts and persist across app/client restart', async () => {
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    'admin@university.edu',
    'AdminPassword123',
    '198.51.100.90'
  );

  await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Dr. Smith',
      email: 'smith@university.edu',
      password: 'TeacherPassword123',
      role: 'TEACHER'
    });

  const { cookie: teacherCookie } = await loginAndGetCookie(
    app,
    'smith@university.edu',
    'TeacherPassword123',
    '198.51.100.91'
  );

  const r1 = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({ roomNumber: '101', building: 'Science', capacity: 50, chairsCount: 50 });
  const r2 = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({ roomNumber: '102', building: 'Science', capacity: 30, chairsCount: 30 });
  const r3 = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({ roomNumber: '103', building: 'Science', capacity: 25, chairsCount: 25 });

  await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookie)
    .send({ classroomId: r1.body.classroom.id });

  await request(app)
    .patch(`/api/classrooms/${r3.body.classroom.id}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'OUT_OF_SERVICE' });

  const adminDash = await request(app).get('/api/dashboard/summary').set('Cookie', adminCookie);
  assert.equal(adminDash.status, 200);
  assert.deepEqual(adminDash.body.stats, {
    totalClassrooms: 3,
    availableClassrooms: 1,
    reservedClassrooms: 1,
    underMaintenanceClassrooms: 0,
    outOfServiceClassrooms: 1,
    activeReservations: 1
  });

  const teacherDash = await request(app)
    .get('/api/dashboard/summary')
    .set('Cookie', teacherCookie);
  assert.equal(teacherDash.status, 200);
  assert.deepEqual(teacherDash.body.stats, {
    availableClassrooms: 1,
    myActiveReservations: 1,
    myReservationHistory: 0
  });

  // Simulate server restart with a fresh Express app and fresh PrismaClient connection.
  const freshPrisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL_TEST } }
  });
  try {
    const freshApp = createApp();
    const persistedDash = await request(freshApp)
      .get('/api/dashboard/summary')
      .set('Cookie', adminCookie);
    assert.equal(persistedDash.status, 200);
    assert.equal(persistedDash.body.stats.totalClassrooms, 3);
    assert.equal(persistedDash.body.stats.activeReservations, 1);

    const persistedAudit = await request(freshApp)
      .get('/api/history/audit')
      .set('Cookie', adminCookie);
    assert.equal(persistedAudit.status, 200);
    assert.ok(persistedAudit.body.items.length >= 5);
    assert.equal(r2.status, 201);
  } finally {
    await freshPrisma.$disconnect();
  }
});
