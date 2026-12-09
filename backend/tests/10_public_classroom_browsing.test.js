import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import request from 'supertest';
import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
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

test('public classroom endpoints expose availability without leaking teacher PII and keep dashboards locked behind 401', async () => {
  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers['set-cookie'][0].split(';')[0];

  const teacherCreate = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Confidential Teacher Name',
      email: 'secret.teacher@university.edu',
      password: 'TeacherPassword123',
      role: 'TEACHER',
      department: 'Computer Science'
    });
  assert.equal(teacherCreate.status, 201);

  const teacherLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'secret.teacher@university.edu', password: 'TeacherPassword123' });
  assert.equal(teacherLogin.status, 200);
  const teacherCookie = teacherLogin.headers['set-cookie'][0].split(';')[0];

  const roomAvail = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'G-101',
      building: 'Block A',
      floor: '1',
      capacity: 40,
      chairsCount: 40,
      computersCount: 2,
      hasProjector: true,
      hasBlackboard: true,
      condition: 'EXCELLENT'
    });
  assert.equal(roomAvail.status, 201);

  const roomResv = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'G-102',
      building: 'Block A',
      floor: '1',
      capacity: 30,
      chairsCount: 30
    });
  assert.equal(roomResv.status, 201);

  const reserve = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookie)
    .send({
      classroomId: roomResv.body.classroom.id,
      notes: 'Private exam preparation note'
    });
  assert.equal(reserve.status, 201);

  // Public visitor can browse & filter classrooms without logging in
  const publicList = await request(app).get('/api/public/classrooms?building=Block%20A');
  assert.equal(publicList.status, 200);
  assert.equal(publicList.body.items.length, 2);

  const reservedItem = publicList.body.items.find((r) => r.id === roomResv.body.classroom.id);
  assert.equal(reservedItem.computedStatus, 'RESERVED');
  assert.equal(reservedItem.activeReservation, undefined);
  assert.equal(reservedItem.teacher, undefined);
  assert.equal(reservedItem.notes, undefined);
  assert.ok(!JSON.stringify(publicList.body).includes('Confidential Teacher Name'));
  assert.ok(!JSON.stringify(publicList.body).includes('secret.teacher@university.edu'));
  assert.ok(!JSON.stringify(publicList.body).includes('Private exam preparation note'));

  const publicDetail = await request(app).get(`/api/public/classrooms/${roomResv.body.classroom.id}`);
  assert.equal(publicDetail.status, 200);
  assert.equal(publicDetail.body.classroom.computedStatus, 'RESERVED');
  assert.equal(publicDetail.body.classroom.activeReservation, undefined);
  assert.equal(publicDetail.body.classroom.openMaintenanceRecords, undefined);
  assert.equal(publicDetail.body.classroom.openEquipmentReports, undefined);

  // Protected Admin & Teacher dashboards/API routes strictly remain 401 when unauthenticated
  const protectedGets = [
    '/api/dashboard/summary',
    '/api/classrooms',
    `/api/classrooms/${roomAvail.body.classroom.id}`,
    '/api/reservations',
    '/api/maintenance',
    '/api/equipment-reports',
    '/api/history',
    '/api/users'
  ];
  for (const path of protectedGets) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, `Expected 401 on protected ${path}, got ${res.status}`);
  }

  // Unauthenticated mutations remain blocked
  const unauthReserve = await request(app)
    .post('/api/reservations')
    .send({ classroomId: roomAvail.body.classroom.id });
  assert.equal(unauthReserve.status, 401);

  const unauthPublicPost = await request(app)
    .post('/api/public/classrooms')
    .send({ roomNumber: 'X' });
  assert.equal(unauthPublicPost.status, 404);
});
