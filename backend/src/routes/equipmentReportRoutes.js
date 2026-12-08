import { Router } from 'express';
import * as equipmentReportController from '../controllers/equipmentReportController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createEquipmentReportSchema,
  equipmentReportQuerySchema,
  idParamSchema,
  updateEquipmentReportSchema
} from '../validators/schemas.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  validate({ query: equipmentReportQuerySchema }),
  asyncHandler(equipmentReportController.list)
);
router.post(
  '/',
  validate({ body: createEquipmentReportSchema }),
  asyncHandler(equipmentReportController.create)
);
router.patch(
  '/:id',
  requireRole('ADMIN'),
  validate({ params: idParamSchema, body: updateEquipmentReportSchema }),
  asyncHandler(equipmentReportController.update)
);

export default router;
