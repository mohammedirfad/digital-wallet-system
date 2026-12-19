import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { ZodError } from 'zod';
import { isProd } from '../config/env';
import { AppError, type ErrorDetail } from '../utils/AppError';
import { logger } from '../utils/logger';

const formatZod = (err: ZodError): ErrorDetail[] =>
  err.issues.map((i) => ({ field: i.path.join('.') || undefined, message: i.message }));

function normalize(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return new AppError(400, 'Validation failed', 'VALIDATION_ERROR', formatZod(err));

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return new AppError(400, 'Validation failed', 'VALIDATION_ERROR', details);
  }
  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, `Invalid value for '${err.path}'`, 'INVALID_ID');
  }

  // NOTE: TokenExpiredError extends JsonWebTokenError, so check it first
  if (err instanceof TokenExpiredError) return AppError.unauthorized('Access token has expired', 'TOKEN_EXPIRED');
  if (err instanceof JsonWebTokenError) return AppError.unauthorized('Invalid token', 'INVALID_TOKEN');

  const e = err as { code?: number | string; type?: string; name?: string; keyPattern?: Record<string, unknown> };
  if (e?.code === 11000) {
    const field = Object.keys(e.keyPattern ?? {})[0];
    return AppError.conflict(`Duplicate value${field ? ` for '${field}'` : ''}`, 'DUPLICATE_RESOURCE');
  }
  if (e?.type === 'entity.parse.failed') return AppError.badRequest('Malformed JSON body', 'INVALID_JSON');
  if (e?.type === 'entity.too.large') return new AppError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
  if (e?.name === 'MongoServerSelectionError' || e?.name === 'MongoNetworkError') {
    return new AppError(503, 'Service temporarily unavailable', 'SERVICE_UNAVAILABLE');
  }

  return new AppError(500, 'Internal server error', 'INTERNAL_ERROR', undefined, false);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const appErr = normalize(err);

  if (appErr.statusCode >= 500) logger.error({ err, requestId: req.requestId }, appErr.message);
  else logger.warn({ code: appErr.code, status: appErr.statusCode, requestId: req.requestId }, appErr.message);

  if (res.headersSent) return;
  res.status(appErr.statusCode).json({
    success: false,
    message: appErr.message,
    code: appErr.code,
    ...(appErr.details ? { errors: appErr.details } : {}),
    requestId: req.requestId,
    ...(!isProd && appErr.statusCode >= 500 ? { stack: (err as Error)?.stack } : {}),
  });
};
