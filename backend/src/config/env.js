import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: envPath, quiet: true });

const emptyToUndefined = (val) =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

const booleanFlag = z.preprocess(
  (val) => val === 'true' || val === true,
  z.boolean()
);

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'test', 'production']).default('development')
  ),
  DEMO_MODE: z.preprocess(emptyToUndefined, booleanFlag.default(false)),
  HOST: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(4000)),
  CORS_ORIGIN: z.preprocess(emptyToUndefined, z.string().min(1).default('http://localhost:4000')),
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.string().trim().optional().default('false')),
  SHUTDOWN_TIMEOUT_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1000).max(60000).default(10000)
  ),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((val) => val.startsWith('mysql://'), 'DATABASE_URL must be a mysql:// URL'),
  DATABASE_URL_TEST: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .optional()
      .refine(
        (val) => !val || val.startsWith('mysql://'),
        'DATABASE_URL_TEST must be a mysql:// URL'
      )
  ),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters')
    .refine(
      (val) => !val.includes('CHANGE_ME'),
      'JWT_SECRET must not use placeholder value'
    ),
  JWT_EXPIRES_IN: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^\d+[smhd]$/, 'JWT_EXPIRES_IN must match <number><s|m|h|d>, e.g. 8h')
      .default('8h')
  ),
  SESSION_RETENTION_DAYS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(3650).default(30)
  ),
  SESSION_CLEANUP_INTERVAL_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).default(3600000)
  ),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1000).default(900000)
  ),
  LOGIN_RATE_LIMIT_MAX: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).default(10)
  ),
  CRON_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(16, 'CRON_SECRET must be at least 16 characters')
      .refine((val) => !val.includes('CHANGE_ME'), 'CRON_SECRET must not use placeholder value')
      .optional()
  )
});

export function parseTrustProxy(raw) {
  if (raw === undefined || raw === null) return false;
  const val = String(raw).trim();
  if (!val || val.toLowerCase() === 'false') return false;
  if (val.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(val)) return Number(val);
  return val;
}

function extractDatabaseName(urlStr) {
  try {
    const parsed = new URL(urlStr);
    return parsed.pathname.replace(/^\//, '').split('/')[0] || '';
  } catch {
    return '';
  }
}

export function parseDurationToMs(duration) {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) {
    throw new Error(`Invalid duration format: ${duration}`);
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return value * multipliers[unit];
}

export function assertTestDatabaseSafety(databaseUrlTest, databaseUrlDev) {
  if (!databaseUrlTest) {
    throw new Error('DATABASE_URL_TEST is required when running tests');
  }
  const testDbName = extractDatabaseName(databaseUrlTest);
  const devDbName = databaseUrlDev ? extractDatabaseName(databaseUrlDev) : '';
  if (testDbName !== 'cats_test') {
    throw new Error(`Safety abort: tests must target database "cats_test", got "${testDbName}"`);
  }
  if (devDbName && devDbName === testDbName) {
    throw new Error('Safety abort: DATABASE_URL_TEST must not match development DATABASE_URL');
  }
  if (databaseUrlTest.includes('/cats_db')) {
    throw new Error('Safety abort: DATABASE_URL_TEST cannot reference cats_db');
  }
}

// When running tests, ensure Prisma connects exclusively to DATABASE_URL_TEST.
if (process.env.NODE_ENV === 'test') {
  assertTestDatabaseSafety(process.env.DATABASE_URL_TEST, process.env.DATABASE_URL);
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Environment validation failed: ${details}`);
}

export function validateProductionConfig(data) {
  if (data.NODE_ENV !== 'production') {
    return;
  }

  const origins = data.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('Production config error: CORS_ORIGIN must specify at least one HTTPS origin');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('Production config error: CORS_ORIGIN cannot use wildcard "*"');
    }
    let url;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Production config error: invalid CORS_ORIGIN URL "${origin}"`);
    }
    if (url.protocol !== 'https:') {
      throw new Error(
        `Production config error: CORS_ORIGIN "${origin}" must use https:// in production`
      );
    }
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1') {
      throw new Error(
        `Production config error: CORS_ORIGIN cannot target localhost ("${origin}")`
      );
    }
  }

  if (data.DATABASE_URL.includes('CHANGE_ME')) {
    throw new Error('Production config error: DATABASE_URL must not contain placeholder credentials');
  }

  if (process.env.VERCEL && !data.CRON_SECRET) {
    throw new Error('Production config error: CRON_SECRET is required on Vercel deployments');
  }
}

validateProductionConfig(parsed.data);

export function isDemoModeEnabled() {
  if (process.env.DEMO_MODE !== undefined) {
    const raw = String(process.env.DEMO_MODE).trim().toLowerCase();
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  }
  return Boolean(env.DEMO_MODE);
}

export const env = {
  ...parsed.data,
  TRUST_PROXY: parseTrustProxy(
    process.env.VERCEL && process.env.TRUST_PROXY === undefined ? '1' : parsed.data.TRUST_PROXY
  ),
  SESSION_TTL_MS: parseDurationToMs(parsed.data.JWT_EXPIRES_IN),
  ALLOWED_ORIGINS: parsed.data.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
};
