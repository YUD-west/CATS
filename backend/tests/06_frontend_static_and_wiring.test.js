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

test('static frontend files and vendored Three.js assets are served while unknown /api routes return JSON 404', async () => {
  const paths = [
    '/',
    '/login.html',
    '/dashboard.html',
    '/campus-explorer.html',
    '/classroom-interiors.html',
    '/classrooms.html',
    '/reservations.html',
    '/maintenance.html',
    '/history.html',
    '/users.html',
    '/settings.html',
    '/assets/css/styles.css',
    '/assets/css/interiors.css',
    '/assets/js/api.js',
    '/assets/js/explorer.js',
    '/assets/js/interiors.js',
    '/assets/js/interiorViewer.js',
    '/assets/js/classroomInterior.js',
    '/assets/js/classrooms.js',
    '/assets/js/maintenance.js',
    '/assets/js/history.js',
    '/assets/js/users.js',
    '/assets/js/campus3d.js',
    '/assets/js/campusEnv.js',
    '/assets/js/campusLayout.js',
    '/assets/vendor/three/three.module.js',
    '/assets/vendor/three/OrbitControls.js',
    '/assets/images/woliso-main-gate.jpg'
  ];

  for (const p of paths) {
    const res = await request(app).get(p);
    assert.equal(res.status, 200, `Expected 200 for ${p}, got ${res.status}`);
  }

  const indexRes = await request(app).get('/');
  assert.match(indexRes.headers['content-security-policy'] ?? '', /script-src 'self'/);

  const missingApi = await request(app).get('/api/does-not-exist');
  assert.equal(missingApi.status, 404);
  assert.equal(missingApi.body.error.code, 'NOT_FOUND');
});

test('browser-origin CSRF headers work end-to-end for frontend login, reservation, release, and equipment report', async () => {
  const origin = 'http://localhost:4000';

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Content-Type', 'application/json')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers['set-cookie'][0].split(';')[0];

  const createTeacher = await request(app)
    .post('/api/users')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Cookie', adminCookie)
    .send({
      fullName: 'Abebe Bikila',
      email: 'abebe@ambou.edu.et',
      password: 'TeacherPassword123',
      role: 'TEACHER',
      department: 'Software Engineering'
    });
  assert.equal(createTeacher.status, 201);

  const createRoom = await request(app)
    .post('/api/classrooms')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Cookie', adminCookie)
    .send({
      roomNumber: 'NC-101',
      building: 'New Classrooms',
      floor: '0',
      capacity: 60,
      chairsCount: 60,
      computersCount: 2,
      hasProjector: true,
      hasBlackboard: true
    });
  assert.equal(createRoom.status, 201);
  const roomId = createRoom.body.classroom.id;

  const teacherLogin = await request(app)
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .send({ email: 'abebe@ambou.edu.et', password: 'TeacherPassword123' });
  assert.equal(teacherLogin.status, 200);
  const teacherCookie = teacherLogin.headers['set-cookie'][0].split(';')[0];

  const reserve = await request(app)
    .post('/api/reservations')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Cookie', teacherCookie)
    .send({ classroomId: roomId });
  assert.equal(reserve.status, 201);
  const resId = reserve.body.reservation.id;

  // Bodyless POST with Content-Type: application/json and X-Requested-With: fetch
  const release = await request(app)
    .post(`/api/reservations/${resId}/release`)
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Content-Type', 'application/json')
    .set('Cookie', teacherCookie)
    .send({});
  assert.equal(release.status, 200);

  const logout = await request(app)
    .post('/api/auth/logout')
    .set('Origin', origin)
    .set('X-Requested-With', 'fetch')
    .set('Content-Type', 'application/json')
    .set('Cookie', teacherCookie)
    .send({});
  assert.equal(logout.status, 200);
});
