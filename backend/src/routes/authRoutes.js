import { Router } from 'express';
import * as authController from '../controllers/authController.js';
import { authenticate } from '../middleware/authenticate.js';
import { createLoginRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { changePasswordSchema, demoLoginSchema, loginSchema } from '../validators/schemas.js';

export function createAuthRouter() {
  const router = Router();
  const loginRateLimiter = createLoginRateLimiter();

  router.post(
    '/login',
    loginRateLimiter,
    validate({ body: loginSchema }),
    asyncHandler(authController.login)
  );
  router.get('/demo-status', asyncHandler(authController.demoStatus));
  router.post(
    '/demo-login',
    validate({ body: demoLoginSchema }),
    asyncHandler(authController.demoLogin)
  );
  router.post('/logout', authenticate, asyncHandler(authController.logout));
  router.post('/logout-all', authenticate, asyncHandler(authController.logoutAll));
  router.get('/me', authenticate, asyncHandler(authController.me));
  router.patch(
    '/password',
    authenticate,
    validate({ body: changePasswordSchema }),
    asyncHandler(authController.changePassword)
  );

  return router;
}

export default createAuthRouter();
