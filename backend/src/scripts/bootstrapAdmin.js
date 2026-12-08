import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma, disconnectPrisma } from '../config/prisma.js';
import { createAuditLog } from '../services/auditService.js';

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email is required').max(191).toLowerCase(),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters long')
    .max(128, 'Password cannot exceed 128 characters')
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter')
    .regex(/[0-9]/, 'Password must include at least one number')
});

const BOOTSTRAP_LOCK_NAME = 'cats_bootstrap_admin';

/**
 * Creates the initial administrator using a single pinned transaction connection
 * for GET_LOCK(), existence check, user creation, audit insert, and RELEASE_LOCK().
 */
export async function bootstrapInitialAdmin(input, db = prisma) {
  const parsed = bootstrapSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid bootstrap input: ${details}`);
  }

  const { fullName, email, password } = parsed.data;
  const passwordHash = await bcrypt.hash(password, 12);

  return db.$transaction(
    async (tx) => {
      const lockRows = await tx.$queryRaw`
        SELECT GET_LOCK(${BOOTSTRAP_LOCK_NAME}, 5) AS acquired
      `;
      if (Number(lockRows?.[0]?.acquired) !== 1) {
        throw new Error('Could not acquire MySQL bootstrap advisory lock');
      }

      try {
        const countRows = await tx.$queryRaw`
          SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN'
        `;
        if (Number(countRows?.[0]?.cnt ?? 0) > 0) {
          throw new Error('Bootstrap blocked: an administrator account already exists.');
        }

        const admin = await tx.user.create({
          data: {
            fullName,
            email,
            passwordHash,
            role: 'ADMIN',
            isActive: true
          },
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            isActive: true,
            createdAt: true
          }
        });

        await createAuditLog(tx, {
          actorId: admin.id,
          action: 'BOOTSTRAP_ADMIN_CREATED',
          entityType: 'USER',
          entityId: admin.id,
          details: { email: admin.email, method: 'CLI_BOOTSTRAP' }
        });

        return admin;
      } finally {
        await tx.$queryRaw`SELECT RELEASE_LOCK(${BOOTSTRAP_LOCK_NAME})`;
      }
    },
    { timeout: 15000 }
  );
}

function askQuestion(rl, prompt) {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

function askHiddenPassword(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true
    });
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function maskedWrite(str) {
      if (str.startsWith(prompt)) {
        origWrite.call(this, prompt);
      } else if (str.includes('\n') || str.includes('\r')) {
        origWrite.call(this, '\n');
      } else {
        origWrite.call(this, '*');
      }
    };
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  let fullName = process.env.BOOTSTRAP_ADMIN_NAME;
  let email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!fullName || !email || !password) {
    if (!process.stdin.isTTY) {
      throw new Error(
        'Missing BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, or BOOTSTRAP_ADMIN_PASSWORD in non-interactive mode.'
      );
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      fullName = fullName || (await askQuestion(rl, 'Initial Admin Full Name: '));
      email = email || (await askQuestion(rl, 'Initial Admin Email: '));
    } finally {
      rl.close();
    }
    password = password || (await askHiddenPassword('Initial Admin Password (min 12 chars): '));
  }

  const admin = await bootstrapInitialAdmin({ fullName, email, password });
  console.log(`Initial administrator provisioned: id=${admin.id}, email=${admin.email}`);
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main()
    .catch((err) => {
      console.error(`Bootstrap failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectPrisma();
    });
}
