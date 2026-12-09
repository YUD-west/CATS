import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const booleanQueryParam = z.preprocess((val) => {
  if (val === 'true' || val === true) return true;
  if (val === 'false' || val === false) return false;
  return val;
}, z.boolean());

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid numeric ID')
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(191).toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128)
});

export const demoLoginSchema = z.object({
  role: z.enum(['TEACHER', 'ADMIN'])
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordSchema
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must differ from current password',
    path: ['newPassword']
  });

export const createUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(191).toLowerCase(),
    password: passwordSchema,
    role: z.enum(['ADMIN', 'TEACHER']),
    department: z.string().trim().max(100).optional().nullable(),
    confirmAdminCreation: z.boolean().optional(),
    currentAdminPassword: z.string().min(1).max(128).optional()
  })
  .superRefine((data, ctx) => {
    if (data.role === 'ADMIN') {
      if (data.confirmAdminCreation !== true) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['confirmAdminCreation'],
          message: 'Creating an administrator requires explicit confirmAdminCreation=true'
        });
      }
      if (!data.currentAdminPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['currentAdminPassword'],
          message: 'Creating an administrator requires currentAdminPassword verification'
        });
      }
    }
  });

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    department: z.string().trim().max(100).nullable().optional(),
    role: z.enum(['ADMIN', 'TEACHER']).optional(),
    isActive: z.boolean().optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const createClassroomSchema = z.object({
  roomNumber: z.string().trim().min(1).max(30),
  building: z.string().trim().min(1).max(80),
  floor: z.string().trim().max(20).nullable().optional(),
  capacity: z.coerce.number().int().min(1).max(5000),
  chairsCount: z.coerce.number().int().min(0).max(5000),
  computersCount: z.coerce.number().int().min(0).max(2000).default(0),
  hasProjector: z.boolean().default(false),
  hasBlackboard: z.boolean().default(true),
  otherEquipment: z.string().trim().max(2000).nullable().optional(),
  condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'POOR']).default('GOOD')
});

export const updateClassroomSchema = z
  .object({
    roomNumber: z.string().trim().min(1).max(30).optional(),
    building: z.string().trim().min(1).max(80).optional(),
    floor: z.string().trim().max(20).nullable().optional(),
    capacity: z.coerce.number().int().min(1).max(5000).optional(),
    chairsCount: z.coerce.number().int().min(0).max(5000).optional(),
    computersCount: z.coerce.number().int().min(0).max(2000).optional(),
    hasProjector: z.boolean().optional(),
    hasBlackboard: z.boolean().optional(),
    otherEquipment: z.string().trim().max(2000).nullable().optional(),
    condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'POOR']).optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const updateClassroomStatusSchema = z.object({
  operationalStatus: z.enum(['OPERATIONAL', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE']),
  reason: z.string().trim().max(500).optional()
});

export const classroomQuerySchema = z.object({
  building: z.string().trim().max(80).optional(),
  roomNumber: z.string().trim().max(30).optional(),
  status: z.enum(['AVAILABLE', 'RESERVED', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE']).optional(),
  minCapacity: z.coerce.number().int().min(0).optional(),
  minChairs: z.coerce.number().int().min(0).optional(),
  minComputers: z.coerce.number().int().min(0).optional(),
  hasProjector: booleanQueryParam.optional(),
  hasBlackboard: booleanQueryParam.optional(),
  condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'POOR']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const createReservationSchema = z.object({
  classroomId: z.coerce.number().int().positive(),
  notes: z.string().trim().max(1000).nullable().optional()
});

export const reservationQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'RELEASED', 'CANCELLED']).optional(),
  classroomId: z.coerce.number().int().positive().optional(),
  teacherId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const interveneReservationSchema = z.object({
  reason: z.string().trim().min(5, 'Intervention reason must be at least 5 characters').max(1000)
});

export const createMaintenanceSchema = z.object({
  classroomId: z.coerce.number().int().positive(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(3000),
  assignedTo: z.string().trim().max(120).nullable().optional(),
  isBlocking: z.boolean().default(true),
  status: z.enum(['REPORTED', 'IN_PROGRESS']).default('REPORTED')
});

export const updateMaintenanceSchema = z
  .object({
    status: z.enum(['REPORTED', 'IN_PROGRESS', 'RESOLVED']).optional(),
    assignedTo: z.string().trim().max(120).nullable().optional(),
    resolutionNotes: z.string().trim().max(3000).nullable().optional(),
    isBlocking: z.boolean().optional(),
    reason: z.string().trim().max(500).optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const maintenanceQuerySchema = z.object({
  classroomId: z.coerce.number().int().positive().optional(),
  status: z.enum(['REPORTED', 'IN_PROGRESS', 'RESOLVED']).optional(),
  isBlocking: booleanQueryParam.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const createEquipmentReportSchema = z.object({
  classroomId: z.coerce.number().int().positive(),
  equipmentItem: z.string().trim().min(2).max(100),
  issueType: z.enum(['DAMAGED', 'MISSING', 'MALFUNCTIONING', 'OTHER']),
  description: z.string().trim().min(5).max(2000)
});

export const updateEquipmentReportSchema = z
  .object({
    status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']).optional(),
    adminNotes: z.string().trim().max(2000).nullable().optional()
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update'
  });

export const equipmentReportQuerySchema = z.object({
  classroomId: z.coerce.number().int().positive().optional(),
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export const auditQuerySchema = z.object({
  classroomId: z.coerce.number().int().positive().optional(),
  actorId: z.coerce.number().int().positive().optional(),
  entityType: z.string().trim().max(50).optional(),
  action: z.string().trim().max(80).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});
