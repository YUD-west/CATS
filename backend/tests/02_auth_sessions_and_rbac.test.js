import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
  loginAndGetCookie,
  prisma,
  resetTestDatabase
} from './testHelper.js';
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import request from 'supertest';
import * as auditService from '../src/services/auditService.js';
import { cleanupExpiredAndRevokedSessions } from '../src/scripts/cleanupSessions.js';

const ADMIN_CREDS = {
  fullName: 'Root Admin',
  email: 'admin@university.edu',
  password: 'AdminPassword123'
};

const TEACHER_CREDS = {
  fullName: 'Prof. Jane Doe',
  email: 'jane.doe@university.edu',
  password: 'TeacherPassword123',
  role: 'TEACHER',
  department: 'Computer Science'
};

let app;

beforeEach(async () => {
  await resetTestDatabase();
  app = createApp();
  await bootstrapInitialAdmin(ADMIN_CREDS);
});

after(async () => {
  await disconnectPrisma();
});

test('health check works and public self-registration endpoints do not exist', async () => {
  const health = await request(app).get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.database, 'connected');

  const reg1 = await request(app).post('/api/auth/register').send({});
  const reg2 = await request(app).post('/api/auth/signup').send({});
  assert.equal(reg1.status, 404);
  assert.equal(reg2.status, 404);
});

test('login sets HttpOnly cookie, hides passwordHash, and logout revokes server session', async () => {
  const { res, cookie } = await loginAndGetCookie(app, ADMIN_CREDS.email, ADMIN_CREDS.password);
  assert.equal(res.status, 200);
  assert.ok(cookie);
  assert.equal(res.body.user.passwordHash, undefined);
  assert.match(res.headers['set-cookie'][0], /HttpOnly/i);
  assert.match(res.headers['set-cookie'][0], /SameSite=Lax/i);

  const meBefore = await request(app).get('/api/auth/me').set('Cookie', cookie);
  assert.equal(meBefore.status, 200);
  assert.equal(meBefore.body.user.email, ADMIN_CREDS.email);

  const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookie);
  assert.equal(logoutRes.status, 200);

  // Replay pre-logout cookie -> must be rejected immediately because DB session is revoked.
  const meAfter = await request(app).get('/api/auth/me').set('Cookie', cookie);
  assert.equal(meAfter.status, 401);
});

test('password change revokes other sessions while preserving current session, and logout-all revokes all', async () => {
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    ADMIN_CREDS.email,
    ADMIN_CREDS.password,
    '198.51.100.10'
  );

  const createTeacherRes = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send(TEACHER_CREDS);
  assert.equal(createTeacherRes.status, 201);

  const s1 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.11'
  );
  const s2 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.12'
  );
  const s3 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.13'
  );

  assert.equal(s1.res.status, 200);
  assert.equal(s2.res.status, 200);
  assert.equal(s3.res.status, 200);

  // Change password using s1 -> s2 and s3 must be revoked, s1 must stay valid.
  const pwRes = await request(app)
    .patch('/api/auth/password')
    .set('Cookie', s1.cookie)
    .send({
      currentPassword: TEACHER_CREDS.password,
      newPassword: 'NewTeacherPass456'
    });
  assert.equal(pwRes.status, 200);
  assert.equal(pwRes.body.revokedOtherSessions, 2);

  const checkS1 = await request(app).get('/api/auth/me').set('Cookie', s1.cookie);
  const checkS2 = await request(app).get('/api/auth/me').set('Cookie', s2.cookie);
  const checkS3 = await request(app).get('/api/auth/me').set('Cookie', s3.cookie);
  assert.equal(checkS1.status, 200);
  assert.equal(checkS2.status, 401);
  assert.equal(checkS3.status, 401);

  // Open a fresh session s4, then call logout-all from s1 -> BOTH s1 and s4 must be revoked.
  const s4 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    'NewTeacherPass456',
    '198.51.100.14'
  );
  assert.equal(s4.res.status, 200);

  const logoutAllRes = await request(app).post('/api/auth/logout-all').set('Cookie', s1.cookie);
  assert.equal(logoutAllRes.status, 200);
  assert.equal(logoutAllRes.body.revokedCount, 2);

  assert.equal((await request(app).get('/api/auth/me').set('Cookie', s1.cookie)).status, 401);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', s4.cookie)).status, 401);
});

test('role change and account deactivation revoke active user sessions immediately', async () => {
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    ADMIN_CREDS.email,
    ADMIN_CREDS.password,
    '198.51.100.20'
  );

  const created = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send(TEACHER_CREDS);
  const teacherId = created.body.user.id;

  const teacherSess1 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.21'
  );
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', teacherSess1.cookie)).status, 200);

  // Admin changes role TEACHER -> ADMIN -> existing session must be revoked.
  const promoteRes = await request(app)
    .patch(`/api/users/${teacherId}`)
    .set('Cookie', adminCookie)
    .send({ role: 'ADMIN' });
  assert.equal(promoteRes.status, 200);
  assert.equal(
    (await request(app).get('/api/auth/me').set('Cookie', teacherSess1.cookie)).status,
    401
  );

  // User logs in again, then gets deactivated -> active session revoked & login blocked.
  const sess2 = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.22'
  );
  assert.equal(sess2.res.status, 200);

  const deactivateRes = await request(app)
    .patch(`/api/users/${teacherId}`)
    .set('Cookie', adminCookie)
    .send({ isActive: false });
  assert.equal(deactivateRes.status, 200);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', sess2.cookie)).status, 401);

  const blockedLogin = await loginAndGetCookie(
    app,
    TEACHER_CREDS.email,
    TEACHER_CREDS.password,
    '198.51.100.23'
  );
  assert.equal(blockedLogin.res.status, 403);
});

test('creating additional ADMIN requires confirmAdminCreation and currentAdminPassword', async () => {
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    ADMIN_CREDS.email,
    ADMIN_CREDS.password,
    '198.51.100.30'
  );

  const missingConfirm = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Second Admin',
      email: 'admin2@university.edu',
      password: 'Admin2Password123',
      role: 'ADMIN'
    });
  assert.equal(missingConfirm.status, 400);

  const wrongPw = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Second Admin',
      email: 'admin2@university.edu',
      password: 'Admin2Password123',
      role: 'ADMIN',
      confirmAdminCreation: true,
      currentAdminPassword: 'WrongPassword123'
    });
  assert.equal(wrongPw.status, 401);

  const okRes = await request(app)
    .post('/api/users')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Second Admin',
      email: 'admin2@university.edu',
      password: 'Admin2Password123',
      role: 'ADMIN',
      confirmAdminCreation: true,
      currentAdminPassword: ADMIN_CREDS.password
    });
  assert.equal(okRes.status, 201);
  assert.equal(okRes.body.user.role, 'ADMIN');
});

test('login rate limiter enforces 429 and audit logs remain append-only across session cleanup', async () => {
  // Obtain admin cookie before triggering failed-login rate limit on localhost.
  const { cookie: adminCookie } = await loginAndGetCookie(
    app,
    ADMIN_CREDS.email,
    ADMIN_CREDS.password
  );

  for (let i = 0; i < 10; i++) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: ADMIN_CREDS.email, password: 'WrongPassword123' });
    assert.equal(res.status, 401);
  }

  const limited = await request(app)
    .post('/api/auth/login')
    .send({ email: ADMIN_CREDS.email, password: ADMIN_CREDS.password });
  assert.equal(limited.status, 429);

  // Verify append-only audit logs have no update/delete API or service methods.
  assert.equal(
    (await request(app).delete('/api/history/audit/1').set('Cookie', adminCookie)).status,
    404
  );
  assert.equal(
    (await request(app).patch('/api/history/audit/1').set('Cookie', adminCookie)).status,
    404
  );
  assert.deepEqual(Object.keys(auditService).sort(), ['createAuditLog', 'listAuditLogs']);

  // Seed an old expired session and run cleanup -> removes old session without touching audit_logs.
  const admin = await prisma.user.findUnique({ where: { email: ADMIN_CREDS.email } });
  await prisma.session.create({
    data: {
      id: '00000000-0000-4000-8000-000000000001',
      userId: admin.id,
      expiresAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000)
    }
  });
  const auditCountBefore = await prisma.auditLog.count();
  const cleanupRes = await cleanupExpiredAndRevokedSessions(30, 1000);
  const auditCountAfter = await prisma.auditLog.count();

  assert.equal(cleanupRes.deletedSessions, 1);
  assert.equal(auditCountAfter, auditCountBefore);
});
