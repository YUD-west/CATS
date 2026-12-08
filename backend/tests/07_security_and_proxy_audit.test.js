import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
  loginAndGetCookie,
  resetTestDatabase
} from './testHelper.js';
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { startSessionCleanupScheduler } from '../src/server.js';

beforeEach(async () => {
  await resetTestDatabase();
  await bootstrapInitialAdmin({
    fullName: 'Root Admin',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });
});

after(async () => {
  await disconnectPrisma();
});

test('TRUST_PROXY defaults to false and blocks X-Forwarded-For rate-limit spoofing', async () => {
  assert.equal(env.TRUST_PROXY, false);

  const directApp = createApp({ trustProxy: false });
  for (let i = 0; i < 10; i++) {
    const res = await request(directApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', `198.51.100.${i + 1}`)
      .send({ email: 'admin@university.edu', password: 'WrongPassword123' });
    assert.equal(res.status, 401);
  }

  // Rotating X-Forwarded-For on the 11th request must STILL hit 429 when trustProxy is false.
  const spoofed = await request(directApp)
    .post('/api/auth/login')
    .set('X-Forwarded-For', '203.0.113.250')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(spoofed.status, 429);
});

test('TRUST_PROXY=1 honors proxy X-Forwarded-For buckets for reverse proxy deployments', async () => {
  const proxiedApp = createApp({ trustProxy: 1 });
  for (let i = 0; i < 10; i++) {
    const res = await request(proxiedApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ email: 'admin@university.edu', password: 'WrongPassword123' });
    assert.equal(res.status, 401);
  }

  const blockedSameIp = await request(proxiedApp)
    .post('/api/auth/login')
    .set('X-Forwarded-For', '203.0.113.10')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(blockedSameIp.status, 429);

  const allowedOtherIp = await request(proxiedApp)
    .post('/api/auth/login')
    .set('X-Forwarded-For', '203.0.113.11')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(allowedOtherIp.status, 200);
});

test('markdown documentation files are never publicly served by express.static', async () => {
  const app = createApp();
  const r1 = await request(app).get('/README.md');
  const r2 = await request(app).get('/FRONTEND_HANDOFF.md');
  assert.equal(r1.status, 404);
  assert.equal(r2.status, 404);
});

test('session cleanup scheduler is disabled in test mode and enabled in non-test mode', () => {
  const testTimer = startSessionCleanupScheduler({ nodeEnv: 'test', intervalMs: 60000 });
  assert.equal(testTimer, null);

  const disabledTimer = startSessionCleanupScheduler({ nodeEnv: 'development', intervalMs: 0 });
  assert.equal(disabledTimer, null);

  const devTimer = startSessionCleanupScheduler({
    nodeEnv: 'development',
    intervalMs: 60000,
    cleanupFn: async () => ({ deletedSessions: 0 })
  });
  assert.ok(devTimer);
  clearInterval(devTimer);
});

test('classroom delete is blocked when maintenance records or equipment reports exist', async () => {
  const app = createApp();
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    'admin@university.edu',
    'AdminPassword123'
  );

  const roomMaint = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({ roomNumber: 'M1', building: 'Block M', capacity: 30, chairsCount: 30 });
  await request(app)
    .post('/api/maintenance')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomMaint.body.classroom.id,
      title: 'Window latch',
      description: 'Latch broken',
      isBlocking: false
    });
  const delMaint = await request(app)
    .delete(`/api/classrooms/${roomMaint.body.classroom.id}`)
    .set('Cookie', adminCookie);
  assert.equal(delMaint.status, 409);

  const roomEq = await request(app)
    .post('/api/classrooms')
    .set('Cookie', adminCookie)
    .send({ roomNumber: 'E1', building: 'Block E', capacity: 30, chairsCount: 30 });
  await request(app)
    .post('/api/equipment-reports')
    .set('Cookie', adminCookie)
    .send({
      classroomId: roomEq.body.classroom.id,
      equipmentItem: 'Chair',
      issueType: 'DAMAGED',
      description: 'Broken leg on front row chair'
    });
  const delEq = await request(app)
    .delete(`/api/classrooms/${roomEq.body.classroom.id}`)
    .set('Cookie', adminCookie);
  assert.equal(delEq.status, 409);
});
