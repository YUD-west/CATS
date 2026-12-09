import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, beforeEach } from 'node:test';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import {
  bootstrapInitialAdmin,
  createApp,
  disconnectPrisma,
  prisma,
  resetTestDatabase
} from './testHelper.js';
import { resolveDatasourceUrl } from '../src/config/prisma.js';
import { validateProductionConfig } from '../src/config/env.js';
import vercelApp from '../../api/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

beforeEach(async () => {
  await resetTestDatabase();
  await bootstrapInitialAdmin({
    fullName: 'Root Admin',
    email: 'admin@university.edu',
    password: 'AdminPassword123'
  });
});

after(async () => {
  delete process.env.CRON_SECRET;
  await disconnectPrisma();
});

test('api/index.js exports Express app cleanly for Vercel without listening and serves /api routes', async () => {
  assert.equal(typeof vercelApp, 'function');
  const health = await request(vercelApp).get('/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: 'ok', database: 'connected' });

  const me = await request(vercelApp).get('/api/auth/me');
  assert.equal(me.status, 401);

  const serverlessApp = createApp({ serveStatic: false });
  const rootStatic = await request(serverlessApp).get('/login.html');
  assert.equal(rootStatic.status, 404);
});

test('shared MySQL rate limiter blocks across independent serverless app instances', async () => {
  const lambda1 = createApp({ trustProxy: 1, serveStatic: false });
  const lambda2 = createApp({ trustProxy: 1, serveStatic: false });
  const lambda3 = createApp({ trustProxy: 1, serveStatic: false });

  for (let i = 0; i < 5; i++) {
    const r = await request(lambda1)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.77')
      .send({ email: 'admin@university.edu', password: 'WrongPassword123' });
    assert.equal(r.status, 401);
  }

  for (let i = 0; i < 5; i++) {
    const r = await request(lambda2)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.77')
      .send({ email: 'admin@university.edu', password: 'WrongPassword123' });
    assert.equal(r.status, 401);
  }

  // Brand-new cold instance #3 enforces 429 from shared MySQL audit_logs failures
  const blocked = await request(lambda3)
    .post('/api/auth/login')
    .set('X-Forwarded-For', '198.51.100.77')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'TOO_MANY_REQUESTS');

  // Different client IP remains unaffected
  const otherIp = await request(lambda3)
    .post('/api/auth/login')
    .set('X-Forwarded-For', '198.51.100.88')
    .send({ email: 'admin@university.edu', password: 'AdminPassword123' });
  assert.equal(otherIp.status, 200);
});

test('/api/cron/cleanup-sessions requires valid CRON_SECRET and preserves active sessions and audit_logs', async () => {
  const app = createApp({ serveStatic: false });

  delete process.env.CRON_SECRET;
  const unconfigured = await request(app).get('/api/cron/cleanup-sessions');
  assert.equal(unconfigured.status, 503);

  process.env.CRON_SECRET = 'cron-test-secret-minimum-16-chars';
  const unauthorized = await request(app)
    .get('/api/cron/cleanup-sessions')
    .set('Authorization', 'Bearer wrong-secret');
  assert.equal(unauthorized.status, 401);

  const admin = await prisma.user.findUnique({ where: { email: 'admin@university.edu' } });
  await prisma.session.create({
    data: {
      id: '00000000-0000-4000-8000-000000000010',
      userId: admin.id,
      expiresAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000)
    }
  });
  await prisma.session.create({
    data: {
      id: '00000000-0000-4000-8000-000000000011',
      userId: admin.id,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000)
    }
  });

  const auditBefore = await prisma.auditLog.count();
  const okRes = await request(app)
    .get('/api/cron/cleanup-sessions')
    .set('Authorization', 'Bearer cron-test-secret-minimum-16-chars');
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.ok, true);
  assert.equal(okRes.body.deletedSessions, 1);

  const validSession = await prisma.session.findUnique({
    where: { id: '00000000-0000-4000-8000-000000000011' }
  });
  assert.ok(validSession);
  assert.equal(await prisma.auditLog.count(), auditBefore);
});

test('resolveDatasourceUrl applies serverless connection_limit=1 by default without overriding explicit limits', () => {
  const autoPooled = resolveDatasourceUrl('mysql://u:p@db.example.com:3306/cats_db?sslaccept=strict', true);
  const parsedAuto = new URL(autoPooled);
  assert.equal(parsedAuto.searchParams.get('connection_limit'), '1');
  assert.equal(parsedAuto.searchParams.get('pool_timeout'), '15');

  const explicit = resolveDatasourceUrl(
    'mysql://u:p@db.example.com:3306/cats_db?connection_limit=3',
    true
  );
  assert.equal(new URL(explicit).searchParams.get('connection_limit'), '3');

  const localUrl = 'mysql://u:p@127.0.0.1:3306/cats_db';
  assert.equal(resolveDatasourceUrl(localUrl, false), localUrl);
});

test('validateProductionConfig requires CRON_SECRET when running on Vercel', () => {
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    assert.throws(
      () =>
        validateProductionConfig({
          NODE_ENV: 'production',
          CORS_ORIGIN: 'https://cats.example.com',
          DATABASE_URL: 'mysql://u:StrongPass@db.example.com:3306/cats_db'
        }),
      /CRON_SECRET is required/i
    );
    assert.doesNotThrow(() =>
      validateProductionConfig({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://cats.example.com',
        DATABASE_URL: 'mysql://u:StrongPass@db.example.com:3306/cats_db',
        CRON_SECRET: 'valid-cron-secret-123456'
      })
    );
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('schema.prisma includes rhel-openssl-3.0.x binaryTarget and root package.json uses ESM', () => {
  const schema = fs.readFileSync(path.join(repoRoot, 'backend/prisma/schema.prisma'), 'utf8');
  assert.match(schema, /binaryTargets\s*=\s*\["native",\s*"rhel-openssl-3\.0\.x"\]/);
  const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(rootPkg.type, 'module');
  const backendPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'backend/package.json'), 'utf8'));
  assert.equal(backendPkg.scripts.postinstall, 'prisma generate');
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  assert.equal(
    vercelCfg.functions?.['api/index.js']?.includeFiles,
    'backend/node_modules/.prisma/client/**'
  );
});

test('api/index.js returns sanitized 503 diagnostic without leaking secrets on env error and ignores empty PORT/HOST', async () => {
  const diagScript = `
    import handler from './api/index.js';
    let statusCode = 200;
    const headers = {};
    let payload = null;
    const res = {
      setHeader(k, v) { headers[k] = v; },
      status(code) { statusCode = code; return this; },
      json(body) { payload = body; return this; }
    };
    await handler({ method: 'GET', url: '/api/health', headers: {} }, res);
    console.log(JSON.stringify({ statusCode, cache: headers['Cache-Control'], payload }));
  `;

  const out = execFileSync(process.execPath, ['--input-type=module', '-e', diagScript], {
    cwd: repoRoot,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      VERCEL: '1',
      PORT: '',
      HOST: '',
      DATABASE_URL: 'mysql://superUser:TopSecretPass99@db.example.com:3306/test',
      JWT_SECRET: 'short'
    },
    encoding: 'utf8'
  });

  const parsed = JSON.parse(out.trim());
  assert.equal(parsed.statusCode, 503);
  assert.equal(parsed.cache, 'no-store');
  assert.equal(parsed.payload.status, 'error');
  assert.equal(parsed.payload.error.code, 'ENV_VALIDATION_FAILED');
  assert.ok(parsed.payload.error.invalidKeys.includes('JWT_SECRET'));
  assert.ok(!parsed.payload.error.invalidKeys.includes('PORT'));
  assert.ok(!out.includes('TopSecretPass99'));
});
