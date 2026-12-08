import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import request from 'supertest';
import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
  loginAndGetCookie,
  prisma,
  resetTestDatabase
} from './testHelper.js';

let app;
let adminCookie;
let teacherCookie;

beforeEach(async () => {
  await resetTestDatabase();
  app = createApp();
  await bootstrapInitialAdmin({
    fullName: 'Admin User',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });

  adminCookie = (
    await loginAndGetCookie(app, 'admin@university.edu', 'AdminPassword123', '198.51.100.50')
  ).cookie;

  await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Teacher One',
      email: 'teacher1@university.edu',
      password: 'TeacherPassword123',
      role: 'TEACHER'
    });

  teacherCookie = (
    await loginAndGetCookie(app, 'teacher1@university.edu', 'TeacherPassword123', '198.51.100.51')
  ).cookie;
});

after(async () => {
  await disconnectPrisma();
});

test('classroom CRUD, duplicate prevention, delete protection, and combined search filters', async () => {
  // Teacher cannot create classrooms.
  const teacherCreate = await request(app)
    .post('/api/classrooms')
    .set('Cookie', teacherCookie)
    .send({
      roomNumber: 'C101',
      building: 'Block C',
      capacity: 45,
      chairsCount: 45,
      hasProjector: true
    });
  assert.equal(teacherCreate.status, 403);

  const c1 = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'C101',
      building: 'Block C',
      floor: '1',
      capacity: 50,
      chairsCount: 45,
      computersCount: 2,
      hasProjector: true,
      hasBlackboard: true,
      condition: 'EXCELLENT'
    });
  assert.equal(c1.status, 201);

  const c2 = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'C102',
      building: 'Block C',
      floor: '1',
      capacity: 30,
      chairsCount: 30,
      computersCount: 0,
      hasProjector: false,
      hasBlackboard: true,
      condition: 'GOOD'
    });
  assert.equal(c2.status, 201);

  // Duplicate (building, roomNumber) -> 409
  const dup = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'C101',
      building: 'Block C',
      capacity: 40,
      chairsCount: 40
    });
  assert.equal(dup.status, 409);

  // Combined search: Block C, minChairs=40, hasProjector=true, status=AVAILABLE
  const search = await request(app)
    .get('/api/classrooms?building=Block%20C&minChairs=40&hasProjector=true&status=AVAILABLE')
    .set('Cookie', teacherCookie);
  assert.equal(search.status, 200);
  assert.equal(search.body.items.length, 1);
  assert.equal(search.body.items[0].roomNumber, 'C101');

  // Unused classroom c2 can be deleted cleanly.
  const delC2 = await request(app)
    .delete(`/api/classrooms/${c2.body.classroom.id}`)
    .set('Cookie', adminCookie);
  assert.equal(delC2.status, 200);

  // Reserve c1, then try to delete c1 -> blocked with 409.
  const reserveRes = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookie)
    .send({ classroomId: c1.body.classroom.id });
  assert.equal(reserveRes.status, 201);

  const delC1 = await request(app)
    .delete(`/api/classrooms/${c1.body.classroom.id}`)
    .set('Cookie', adminCookie);
  assert.equal(delC1.status, 409);
});

test('blocking maintenance, OUT_OF_SERVICE preservation, multi-record guard, and equipment reports', async () => {
  const roomRes = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'A201',
      building: 'Block A',
      capacity: 60,
      chairsCount: 60,
      hasProjector: true
    });
  const roomId = roomRes.body.classroom.id;

  // Teacher submits equipment report -> room stays AVAILABLE.
  const eqRes = await request(app)
    .post('/api/equipment-reports')
    .set('Cookie', teacherCookie)
    .send({
      classroomId: roomId,
      equipmentItem: 'Projector Remote',
      issueType: 'MISSING',
      description: 'Remote control missing from podium'
    });
  assert.equal(eqRes.status, 201);

  const roomAfterReport = await request(app)
    .get(`/api/classrooms/${roomId}`)
    .set('Cookie', teacherCookie);
  assert.equal(roomAfterReport.body.classroom.computedStatus, 'AVAILABLE');

  // Teacher reserves the room.
  const resBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookie)
    .send({ classroomId: roomId });
  assert.equal(resBook.status, 201);

  // Admin creates blocking maintenance #1 while active reservation exists:
  // must transition OPERATIONAL -> UNDER_MAINTENANCE, flag reservation, and preserve active reservation.
  const m1 = await request(app)
    .post('/api/maintenance')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomId,
      title: 'HVAC Leak',
      description: 'Water leaking from ceiling vent',
      isBlocking: true
    });
  assert.equal(m1.status, 201);
  assert.equal(m1.body.maintenanceRecord.flaggedDuringActiveReservation, true);
  assert.equal(m1.body.maintenanceRecord.classroom.operationalStatus, 'UNDER_MAINTENANCE');

  const activeStillExists = await prisma.reservation.findUnique({
    where: { id: resBook.body.reservation.id }
  });
  assert.equal(activeStillExists.status, 'ACTIVE');

  // Admin creates blocking maintenance #2.
  const m2 = await request(app)
    .post('/api/maintenance')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomId,
      title: 'Electrical Panel Fault',
      description: 'Breaker tripping on row 2',
      isBlocking: true
    });
  assert.equal(m2.status, 201);

  // Resolve m1 only -> does NOT auto-restore AND restoration must still be blocked (409) because m2 is unresolved!
  const resolveM1 = await request(app)
    .patch(`/api/maintenance/${m1.body.maintenanceRecord.id}`)
    .set('Cookie', adminCookie)
    .send({ status: 'RESOLVED', resolutionNotes: 'HVAC drain cleared' });
  assert.equal(resolveM1.status, 200);

  const restoreBlocked = await request(app)
    .patch(`/api/classrooms/${roomId}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'OPERATIONAL' });
  assert.equal(restoreBlocked.status, 409);

  // Resolve m2 -> room STILL stays UNDER_MAINTENANCE until admin explicitly restores it.
  const resolveM2 = await request(app)
    .patch(`/api/maintenance/${m2.body.maintenanceRecord.id}`)
    .set('Cookie', adminCookie)
    .send({ status: 'RESOLVED', resolutionNotes: 'Breaker replaced' });
  assert.equal(resolveM2.status, 200);

  const beforeRestore = await request(app)
    .get(`/api/classrooms/${roomId}`)
    .set('Cookie', adminCookie);
  assert.equal(beforeRestore.body.classroom.operationalStatus, 'UNDER_MAINTENANCE');

  // Now explicit restore succeeds -> because active reservation was preserved, computedStatus is RESERVED!
  const restoreOk = await request(app)
    .patch(`/api/classrooms/${roomId}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'OPERATIONAL', reason: 'All blocking repairs completed' });
  assert.equal(restoreOk.status, 200);
  assert.equal(restoreOk.body.classroom.computedStatus, 'RESERVED');

  // Create non-blocking maintenance -> leaves OPERATIONAL intact.
  const mNonBlocking = await request(app)
    .post('/api/maintenance')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomId,
      title: 'Scuffed Wall Paint',
      description: 'Cosmetic touch-up needed',
      isBlocking: false
    });
  assert.equal(mNonBlocking.status, 201);
  assert.equal(mNonBlocking.body.maintenanceRecord.classroom.operationalStatus, 'OPERATIONAL');

  // Toggle non-blocking -> blocking requires ADMIN and logs MAINTENANCE_BLOCKING_CHANGED + transitions to UNDER_MAINTENANCE.
  const toggleRes = await request(app)
    .patch(`/api/maintenance/${mNonBlocking.body.maintenanceRecord.id}`)
    .set('Cookie', adminCookie)
    .send({ isBlocking: true, reason: 'Paint fumes require closure' });
  assert.equal(toggleRes.status, 200);
  assert.equal(toggleRes.body.maintenanceRecord.classroom.operationalStatus, 'UNDER_MAINTENANCE');

  // If classroom is OUT_OF_SERVICE, creating blocking maintenance must NOT downgrade it to UNDER_MAINTENANCE.
  await request(app)
    .patch(`/api/classrooms/${roomId}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'OUT_OF_SERVICE', reason: 'Roof structural work' });

  const mWhileOut = await request(app)
    .post('/api/maintenance')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomId,
      title: 'Ceiling Tile Replacement',
      description: 'Replace damaged tiles',
      isBlocking: true
    });
  assert.equal(mWhileOut.status, 201);
  assert.equal(mWhileOut.body.maintenanceRecord.classroom.operationalStatus, 'OUT_OF_SERVICE');
});
