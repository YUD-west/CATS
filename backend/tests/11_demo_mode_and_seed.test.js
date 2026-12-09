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
  delete process.env.DEMO_MODE;
  await resetTestDatabase();
  app = createApp();
  await bootstrapInitialAdmin({
    fullName: 'Root Admin',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });
});

after(async () => {
  delete process.env.DEMO_MODE;
  await disconnectPrisma();
});

test('DEMO_MODE disabled by default keeps demo-login locked (404) and does not seed empty database', async () => {
  const status = await request(app).get('/api/auth/demo-status');
  assert.equal(status.status, 200);
  assert.deepEqual(status.body, { demoMode: false });

  const demoAttempt = await request(app)
    .post('/api/auth/demo-login')
    .send({ role: 'ADMIN' });
  assert.equal(demoAttempt.status, 404);

  const pub = await request(app).get('/api/public/classrooms');
  assert.equal(pub.status, 200);
  assert.equal(pub.body.items.length, 0);
});

test('DEMO_MODE=true auto-seeds Woliso Campus classrooms and allows role-safe Teacher & Admin demo evaluation', async () => {
  process.env.DEMO_MODE = 'true';

  const status = await request(app).get('/api/auth/demo-status');
  assert.equal(status.status, 200);
  assert.deepEqual(status.body, { demoMode: true });

  // Public browsing auto-populates 12 Woliso Campus classrooms idempotently
  const pub = await request(app).get('/api/public/classrooms');
  assert.equal(pub.status, 200);
  assert.equal(pub.body.pagination.total, 12);
  assert.equal(pub.body.items[0].activeReservation, undefined);

  // Teacher demo session can reserve an AVAILABLE room, release it, and cannot read /api/users
  const teacherRes = await request(app)
    .post('/api/auth/demo-login')
    .send({ role: 'TEACHER' });
  assert.equal(teacherRes.status, 200);
  assert.equal(teacherRes.body.user.role, 'TEACHER');
  const teacherCookie = teacherRes.headers['set-cookie'][0].split(';')[0];

  const availableRoom = pub.body.items.find((r) => r.computedStatus === 'AVAILABLE');
  assert.ok(availableRoom);

  const book = await request(app)
    .post('/api/reservations')
    .set('Cookie', teacherCookie)
    .send({ classroomId: availableRoom.id, notes: 'Demo lecture check' });
  assert.equal(book.status, 201);

  const forbiddenUsers = await request(app)
    .get('/api/users')
    .set('Cookie', teacherCookie);
  assert.equal(forbiddenUsers.status, 403);

  // Admin demo session can inspect dashboard & users while RBAC still blocks teacher-only reserve
  const adminRes = await request(app)
    .post('/api/auth/demo-login')
    .send({ role: 'ADMIN' });
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.body.user.role, 'ADMIN');
  const adminCookie = adminRes.headers['set-cookie'][0].split(';')[0];

  const summary = await request(app)
    .get('/api/dashboard/summary')
    .set('Cookie', adminCookie);
  assert.equal(summary.status, 200);
  assert.equal(summary.body.stats.totalClassrooms, 12);

  const adminUsers = await request(app)
    .get('/api/users')
    .set('Cookie', adminCookie);
  assert.equal(adminUsers.status, 200);

  const anotherAvail = pub.body.items.find(
    (r) => r.computedStatus === 'AVAILABLE' && r.id !== availableRoom.id
  );
  const forbiddenReserve = await request(app)
    .post('/api/reservations')
    .set('Cookie', adminCookie)
    .send({ classroomId: anotherAvail.id });
  assert.equal(forbiddenReserve.status, 403);
});
