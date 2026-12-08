import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export function sanitizeLogMessage(value) {
  return String(value ?? '').replace(/mysql:\/\/\S+/gi, 'mysql://[REDACTED]');
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      }
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = String(err.meta?.target ?? '');
      const message = target.includes('active_classroom_id')
        ? 'Classroom is already reserved'
        : target.includes('building')
          ? 'A classroom with this room number already exists in this building'
          : target.includes('email')
            ? 'An account with this email already exists'
            : 'Unique constraint conflict';
      return res.status(409).json({
        error: {
          code: 'CONFLICT',
          message
        }
      });
    }

    if (err.code === 'P2003') {
      return res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'Operation blocked by related records'
        }
      });
    }

    if (err.code === 'P2025') {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Requested record was not found'
        }
      });
    }
  }

  // MySQL 8 CHECK constraint violation (3819)
  const rawCode = err?.meta?.code ?? err?.code;
  if (String(rawCode) === '3819') {
    return res.status(409).json({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'Database consistency rule rejected this operation'
      }
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body'
      }
    });
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[CATS Error]', err?.name ?? 'Error', sanitizeLogMessage(err?.message ?? err));
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred'
    }
  });
}
