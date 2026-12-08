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
let teacherCookies = [];
let classroomId;

beforeEach(async () => {
  await resetTestDatabase();
  app = createApp();
  teacherCookies = [];

  await bootstrapInitialAdmin({
    fullName: 'Root Admin',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });

  adminCookie = (
    await loginAndGetCookie(app, 'admin@university.edu', 'AdminPassword123', '198.51.100.60')
  ).cookie;

  const roomRes = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'B301',
      building: 'Block B',
      capacity: 40,
      chairsCount: 40,
      hasProjector: true
    });
  classroomId = roomRes.body.classroom.id;

  // Provision 10 distinct teachers for concurrency testing.
  for (let i = 1; i <= 10; i++) {
    const email = `teacher${i}@university.edu`;
    await request(app)
      .post('/api/users')
      .set('Cookie', adminCookie)
      .send({
        fullName: `Teacher ${i}`,
        email,
        password: 'TeacherPassword123',
        role: 'TEACHER'
      });
    const login = await loginAndGetCookie(app, email, 'TeacherPassword123', `198.51.100.${70 + i}`);
    teacherCookies.push(login.cookie);
  }
});

after(async () => {
  await disconnectPrisma();
});

test('ADMIN cannot create ordinary reservations and TEACHER cannot release another teacher reservation', async () => {
  const adminBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', adminCookie)
    .send({ classroomId });
  assert.equal(adminBook.status, 403);

  const bookRes = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookies[0])
    .send({ classroomId, notes: 'Algorithms Lecture' });
  assert.equal(bookRes.status, 201);
  const reservationId = bookRes.body.reservation.id;

  // Teacher 2 tries to release Teacher 1's reservation -> 403 Forbidden.
  const otherRelease = await request(app)
    .post(`/api/reservations/${reservationId}/release`)
    .set('Cookie', teacherCookies[1]);
  assert.equal(otherRelease.status, 403);
});

test('simultaneous reservation contention: 10 concurrent requests -> strictly 1 succeeds, 9 get 409', async () => {
  const responses = await Promise.all(
    teacherCookies.map((cookie, idx) =>
      request(app)
        .post('/api/reservations')
        .set('Cookie', cookie)
        .send({ classroomId, notes: `Concurrent attempt ${idx + 1}` })
    )
  );

  const successes = responses.filter((r) => r.status === 201);
  const conflicts = responses.filter((r) => r.status === 409);

  assert.equal(successes.length, 1, `Expected 1 success, got ${successes.length}`);
  assert.equal(conflicts.length, 9, `Expected 9 conflicts, got ${conflicts.length}`);

  const activeInDb = await prisma.reservation.findMany({
    where: { classroomId, status: 'ACTIVE' }
  });
  const totalInDb = await prisma.reservation.count({ where: { classroomId } });
  assert.equal(activeInDb.length, 1);
  assert.equal(totalInDb, 1);
  assert.equal(activeInDb[0].activeClassroomId, classroomId);
});

test('release-and-rebook integrity, double-release protection, and release during maintenance', async () => {
  // 1. Teacher 1 books.
  const firstBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookies[0])
    .send({ classroomId, notes: 'Morning class' });
  assert.equal(firstBook.status, 201);
  const res1Id = firstBook.body.reservation.id;

  // 2. Simultaneous double release -> 1 succeeds (200), 1 gets 409.
  const doubleRelease = await Promise.all([
    request(app).post(`/api/reservations/${res1Id}/release`).set('Cookie', teacherCookies[0]),
    request(app).post(`/api/reservations/${res1Id}/release`).set('Cookie', teacherCookies[0])
  ]);
  assert.equal(doubleRelease.filter((r) => r.status === 200).length, 1);
  assert.equal(doubleRelease.filter((r) => r.status === 409).length, 1);

  const releasedRow = await prisma.reservation.findUnique({ where: { id: res1Id } });
  assert.equal(releasedRow.status, 'RELEASED');
  assert.ok(releasedRow.releasedAt !== null);
  assert.equal(releasedRow.activeClassroomId, null);

  // 3. Teacher 2 rebooks same classroom cleanly while history preserves Teacher 1's RELEASED row.
  const secondBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookies[1])
    .send({ classroomId, notes: 'Afternoon lab' });
  assert.equal(secondBook.status, 201);
  const res2Id = secondBook.body.reservation.id;

  const history = await prisma.reservation.findMany({
    where: { classroomId },
    orderBy: { id: 'asc' }
  });
  assert.equal(history.length, 2);
  assert.equal(history[0].status, 'RELEASED');
  assert.equal(history[1].status, 'ACTIVE');

  // 4. Admin marks classroom UNDER_MAINTENANCE while Teacher 2 holds ACTIVE reservation.
  await request(app)
    .patch(`/api/classrooms/${classroomId}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'UNDER_MAINTENANCE', reason: 'Projector replacement' });

  // Teacher 2 releases -> room must remain UNDER_MAINTENANCE (NOT AVAILABLE), blocking Teacher 3!
  const rel2 = await request(app)
    .post(`/api/reservations/${res2Id}/release`)
    .set('Cookie', teacherCookies[1]);
  assert.equal(rel2.status, 200);
  assert.equal(rel2.body.reservation.classroomComputedStatus, 'UNDER_MAINTENANCE');

  const blockedBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookies[2])
    .send({ classroomId });
  assert.equal(blockedBook.status, 409);

  // 5. Restore room, Teacher 3 books, then Admin intervenes (mandatory reason required).
  await request(app)
    .patch(`/api/classrooms/${classroomId}/status`)
    .set('Cookie', adminCookie)
    .send({ operationalStatus: 'OPERATIONAL' });

  const thirdBook = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookies[2])
    .send({ classroomId });
  assert.equal(thirdBook.status, 201);
  const res3Id = thirdBook.body.reservation.id;

  const badIntervene = await request(app)
    .post(`/api/reservations/${res3Id}/intervene`)
    .set('Cookie', adminCookie)
    .send({ reason: 'No' });
  assert.equal(badIntervene.status, 400);

  const okIntervene = await request(app)
    .post(`/api/reservations/${res3Id}/intervene`)
    .set('Cookie', adminCookie)
    .send({ reason: 'Emergency electrical inspection required' });
  assert.equal(okIntervene.status, 200);
  assert.equal(okIntervene.body.reservation.status, 'CANCELLED');
  assert.equal(okIntervene.body.reservation.activeClassroomId, null);
});
