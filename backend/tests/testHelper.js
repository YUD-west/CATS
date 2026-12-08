import './setupEnv.js';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { prisma, disconnectPrisma } from '../src/config/prisma.js';
import { createApp } from '../src/app.js';
import { bootstrapInitialAdmin } from '../src/scripts/bootstrapAdmin.js';

if (env.NODE_ENV !== 'test' || !env.DATABASE_URL.includes('/cats_test')) {
  throw new Error('CRITICAL SAFETY STOP: Tests must execute with NODE_ENV=test against cats_test');
}

export { prisma, disconnectPrisma, createApp, bootstrapInitialAdmin, PrismaClient };

export async function assertConnectedToCatsTest() {
  const rows = await prisma.$queryRaw`SELECT DATABASE() AS dbName`;
  const dbName = rows?.[0]?.dbName;
  if (dbName !== 'cats_test') {
    throw new Error(`CRITICAL SAFETY STOP: Expected cats_test, connected to "${dbName}"`);
  }
}

export async function resetTestDatabase() {
  await assertConnectedToCatsTest();
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.deleteMany();
    await tx.equipmentReport.deleteMany();
    await tx.maintenanceRecord.deleteMany();
    await tx.reservation.deleteMany();
    await tx.classroom.deleteMany();
    await tx.session.deleteMany();
    await tx.user.deleteMany();
  });
}

export function extractSessionCookie(res) {
  const setCookie = res.headers['set-cookie'];
  if (!Array.isArray(setCookie)) return null;
  const match = setCookie.find((c) => c.startsWith('cats_session='));
  return match ? match.split(';')[0] : null;
}

export async function loginAndGetCookie(app, email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return {
    res,
    cookie: extractSessionCookie(res)
  };
}
