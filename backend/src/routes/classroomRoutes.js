import { Router } from 'express';
import * as classroomController from '../controllers/classroomController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  classroomQuerySchema,
  createClassroomSchema,
  idParamSchema,
  updateClassroomSchema,
  updateClassroomStatusSchema
} from '../validators/schemas.js';

const router = Router();

router.use(authenticate);

router.get('/', validate({ query: classroomQuerySchema }), asyncHandler(classroomController.list));
router.get('/:id', validate({ params: idParamSchema }), asyncHandler(classroomController.getById));
router.post(
  '/',
  requireRole('ADMIN'),
  validate({ body: createClassroomSchema }),
  asyncHandler(classroomController.create)
);
router.patch(
  '/:id',
  requireRole('ADMIN'),
  validate({ params: idParamSchema, body: updateClassroomSchema }),
  asyncHandler(classroomController.update)
);
router.patch(
  '/:id/status',
  requireRole('ADMIN'),
  validate({ params: idParamSchema, body: updateClassroomStatusSchema }),
  asyncHandler(classroomController.updateStatus)
);
router.delete(
  '/:id',
  requireRole('ADMIN'),
  validate({ params: idParamSchema }),
  asyncHandler(classroomController.remove)
);

export default router;
