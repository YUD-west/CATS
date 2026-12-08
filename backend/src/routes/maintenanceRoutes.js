import { Router } from 'express';
import * as maintenanceController from '../controllers/maintenanceController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createMaintenanceSchema,
  idParamSchema,
  maintenanceQuerySchema,
  updateMaintenanceSchema
} from '../validators/schemas.js';

const router = Router();

router.use(authenticate);
router.use(requireRole('ADMIN'));

router.get('/', validate({ query: maintenanceQuerySchema }), asyncHandler(maintenanceController.list));
router.post('/', validate({ body: createMaintenanceSchema }), asyncHandler(maintenanceController.create));
router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateMaintenanceSchema }),
  asyncHandler(maintenanceController.update)
);

export default router;
