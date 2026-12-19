import type { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'OK',
  statusCode = 200,
  meta?: { pagination?: PaginationMeta },
) {
  return res.status(statusCode).json({ success: true, message, data, ...(meta ? { meta } : {}) });
}
