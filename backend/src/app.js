import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { errorHandler } from './middleware/errorHandler.js';
import { corsMiddleware, csrfOriginGuard, securityHeaders } from './middleware/security.js';
import { createAuthRouter } from './routes/authRoutes.js';
import classroomRoutes from './routes/classroomRoutes.js';
import cronRoutes from './routes/cronRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import equipmentReportRoutes from './routes/equipmentReportRoutes.js';
import historyRoutes from './routes/historyRoutes.js';
import maintenanceRoutes from './routes/maintenanceRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import reservationRoutes from './routes/reservationRoutes.js';
import userRoutes from './routes/userRoutes.js';
import { NotFoundError } from './utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({
  trustProxy = env.TRUST_PROXY,
  serveStatic = !Boolean(process.env.VERCEL)
} = {}) {
  const app = express();
  const isProd = env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', csrfOriginGuard);

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.status(200).json({ status: 'ok', database: 'connected' });
    } catch {
      return res.status(503).json({ status: 'degraded', database: 'unavailable' });
    }
  });

  app.use('/api/public', publicRoutes);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/classrooms', classroomRoutes);
  app.use('/api/reservations', reservationRoutes);
  app.use('/api/maintenance', maintenanceRoutes);
  app.use('/api/equipment-reports', equipmentReportRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/cron', cronRoutes);

  if (serveStatic) {
    // Never serve markdown or internal documentation files from the public webroot.
    app.use((req, res, next) => {
      if (req.path.toLowerCase().endsWith('.md')) {
        return res.status(404).type('text/plain').send('Not Found');
      }
      return next();
    });

    app.use(
      express.static(path.join(__dirname, '../../frontend'), {
        dotfiles: 'ignore',
        setHeaders(res, filePath) {
          if (!isProd || filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
            return;
          }
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.includes('/assets/vendor/three/')) {
            res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        }
      })
    );
  }

  app.use('/api', (_req, _res, next) => {
    next(new NotFoundError('API endpoint not found'));
  });

  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
