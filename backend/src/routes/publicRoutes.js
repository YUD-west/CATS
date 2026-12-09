import { Router } from 'express';
import { isDemoModeEnabled } from '../config/env.js';
import { ensureCampusDemoData } from '../scripts/seedCampus.js';
import * as classroomService from '../services/classroomService.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { classroomQuerySchema, idParamSchema } from '../validators/schemas.js';

const router = Router();

router.get(
  '/classrooms',
  validate({ query: classroomQuerySchema }),
  asyncHandler(async (req, res) => {
    if (isDemoModeEnabled()) {
      await ensureCampusDemoData({ includeSampleActivity: true });
    }
    const result = await classroomService.listPublicClassrooms(req.validated.query);
    return res.json(result);
  })
);

router.get(
  '/classrooms/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const classroom = await classroomService.getPublicClassroomById(req.validated.params.id);
    return res.json({ classroom });
  })
);

export default router;
