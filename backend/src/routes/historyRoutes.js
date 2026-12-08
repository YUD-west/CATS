import { Router } from 'express';
import * as historyController from '../controllers/historyController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { auditQuerySchema, reservationQuerySchema } from '../validators/schemas.js';

const router = Router();

router.use(authenticate);

router.get(
  '/reservations',
  validate({ query: reservationQuerySchema }),
  asyncHandler(historyController.reservations)
);
router.get(
  '/audit',
  requireRole('ADMIN'),
  validate({ query: auditQuerySchema }),
  asyncHandler(historyController.audit)
);

export default router;
