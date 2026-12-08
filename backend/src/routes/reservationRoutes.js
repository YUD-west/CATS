import { Router } from 'express';
import * as reservationController from '../controllers/reservationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createReservationSchema,
  idParamSchema,
  interveneReservationSchema,
  reservationQuerySchema
} from '../validators/schemas.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requireRole('TEACHER'),
  validate({ body: createReservationSchema }),
  asyncHandler(reservationController.create)
);
router.get('/', validate({ query: reservationQuerySchema }), asyncHandler(reservationController.list));
router.get('/:id', validate({ params: idParamSchema }), asyncHandler(reservationController.getById));
router.post(
  '/:id/release',
  requireRole('TEACHER'),
  validate({ params: idParamSchema }),
  asyncHandler(reservationController.release)
);
router.post(
  '/:id/intervene',
  requireRole('ADMIN'),
  validate({ params: idParamSchema, body: interveneReservationSchema }),
  asyncHandler(reservationController.intervene)
);

export default router;
