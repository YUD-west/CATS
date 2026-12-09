import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

export function resolveDatasourceUrl(rawUrl, isServerless = Boolean(process.env.VERCEL)) {
  if (!isServerless) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '1');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '15');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export const prisma =
  globalForPrisma.__catsPrisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: resolveDatasourceUrl(env.DATABASE_URL)
      }
    },
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
  });

globalForPrisma.__catsPrisma = prisma;

export async function disconnectPrisma() {
  await prisma.$disconnect();
}
