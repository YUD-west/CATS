import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createApp, disconnectPrisma } from './testHelper.js';
import { validateProductionConfig } from '../src/config/env.js';
import { sanitizeLogMessage } from '../src/middleware/errorHandler.js';
import { configureHttpServerTimeouts } from '../src/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

after(async () => {
  await disconnectPrisma();
});

const validProdBase = {
  NODE_ENV: 'production',
  PORT: 4000,
  CORS_ORIGIN: 'https://cats.ambouniversity.edu.et',
  TRUST_PROXY: '1',
  DATABASE_URL: 'mysql://cats_prod:Str0ngProdPass!@db.example.com:3306/cats_db',
  JWT_SECRET: 'a'.repeat(64),
  JWT_EXPIRES_IN: '8h',
  SESSION_RETENTION_DAYS: 30,
  SESSION_CLEANUP_INTERVAL_MS: 3600000,
  LOGIN_RATE_LIMIT_WINDOW_MS: 900000,
  LOGIN_RATE_LIMIT_MAX: 10
};

test('validateProductionConfig accepts strict HTTPS deployment settings', () => {
  assert.doesNotThrow(() => validateProductionConfig(validProdBase));
});

test('validateProductionConfig fails fast on localhost, http://, wildcard, or CHANGE_ME DB creds in production', () => {
  assert.throws(
    () => validateProductionConfig({ ...validProdBase, CORS_ORIGIN: 'http://localhost:4000' }),
    /must use https:\/\//i
  );
  assert.throws(
    () => validateProductionConfig({ ...validProdBase, CORS_ORIGIN: 'https://localhost' }),
    /cannot target localhost/i
  );
  assert.throws(
    () => validateProductionConfig({ ...validProdBase, CORS_ORIGIN: '*' }),
    /wildcard/i
  );
  assert.throws(
    () =>
      validateProductionConfig({
        ...validProdBase,
        DATABASE_URL: 'mysql://cats_app:CHANGE_ME@127.0.0.1:3306/cats_db'
      }),
    /placeholder credentials/i
  );
});

test('API responses disable caching, hide X-Powered-By, and enforce strict CSP directives', async () => {
  const app = createApp();
  const healthRes = await request(app).get('/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers['cache-control'], 'no-store');
  assert.equal(healthRes.headers['x-powered-by'], undefined);

  const pageRes = await request(app).get('/login.html');
  assert.equal(pageRes.status, 200);
  const csp = pageRes.headers['content-security-policy'] ?? '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /script-src-attr 'none'/);
  assert.match(csp, /style-src 'self'/);
  assert.equal(csp.includes("'unsafe-inline'"), false);
  assert.match(csp, /img-src 'self' data:/);
  assert.match(csp, /connect-src 'self'/);
});

test('sanitizeLogMessage redacts MySQL connection credentials from unexpected errors', () => {
  const raw = 'Can not reach mysql://cats_prod:SuperSecretPass@10.0.0.5:3306/cats_db';
  const sanitized = sanitizeLogMessage(raw);
  assert.equal(sanitized.includes('SuperSecretPass'), false);
  assert.match(sanitized, /mysql:\/\/\[REDACTED\]/);
});

test('configureHttpServerTimeouts sets proxy-safe keepAlive and header timeouts', () => {
  const srv = http.createServer();
  configureHttpServerTimeouts(srv);
  assert.ok(srv.keepAliveTimeout >= 65000);
  assert.ok(srv.headersTimeout > srv.keepAliveTimeout);
  assert.equal(srv.requestTimeout, 30000);
});

test('Prisma CLI is pinned in production dependencies and aligned with package-lock.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'backend/package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(repoRoot, 'backend/package-lock.json'), 'utf8'));
  assert.equal(pkg.dependencies.prisma, '^6.6.0');
  assert.equal(pkg.dependencies['@prisma/client'], '^6.6.0');
  assert.equal(pkg.devDependencies.prisma, undefined);
  assert.equal(
    lock.packages['node_modules/prisma'].version,
    lock.packages['node_modules/@prisma/client'].version
  );
  assert.equal(lock.packages['node_modules/prisma'].dev, undefined);
  assert.equal(lock.packages['node_modules/prisma'].devOptional, undefined);
});

test('vercel.json and render.yaml match approved deployment architecture and strict CSP', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  assert.equal(vercel.outputDirectory, 'frontend');
  assert.equal(vercel.rewrites?.[0]?.source, '/api/:path*');
  assert.match(vercel.rewrites?.[0]?.destination ?? '', /^https:\/\/.+\/api\/:path\*$/);
  const staticHeaders = vercel.headers?.find((h) => h.source === '/((?!api/).*)')?.headers ?? [];
  const cspHeader = staticHeaders.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  assert.match(cspHeader, /object-src 'none'/);
  assert.match(cspHeader, /script-src 'self'/);
  assert.match(cspHeader, /style-src 'self'/);
  assert.equal(cspHeader.includes("'unsafe-inline'"), false);

  const renderYaml = fs.readFileSync(path.join(repoRoot, 'render.yaml'), 'utf8');
  assert.match(renderYaml, /rootDir:\s*backend/);
  assert.match(renderYaml, /healthCheckPath:\s*\/api\/health/);
  assert.match(renderYaml, /preDeployCommand:\s*npm run prisma:deploy/);
  assert.match(renderYaml, /startCommand:\s*npm start/);
});
