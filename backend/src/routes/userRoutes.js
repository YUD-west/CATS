import { Router } from 'express';
import * as userController from '../controllers/userController.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createUserSchema, idParamSchema, updateUserSchema } from '../validators/schemas.js';

const router = Router();

router.use(authenticate);
router.use(requireRole('ADMIN'));

router.get('/', asyncHandler(userController.list));
router.post('/', validate({ body: createUserSchema }), asyncHandler(userController.create));
router.patch(
  '/:id',
  validate({ params: idParamSchema, body: updateUserSchema }),
  asyncHandler(userController.update)
);

export default router;
