export interface ErrorDetail {
  field?: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code: string = 'ERROR',
    public readonly details?: ErrorDetail[] | Record<string, unknown>,
    public readonly isOperational: boolean = true,
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, code = 'BAD_REQUEST', details?: AppError['details']) {
    return new AppError(400, message, code, details);
  }
  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new AppError(401, message, code);
  }
  static forbidden(message = 'You do not have permission to perform this action', code = 'FORBIDDEN') {
    return new AppError(403, message, code);
  }
  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new AppError(404, message, code);
  }
  static conflict(message: string, code = 'CONFLICT') {
    return new AppError(409, message, code);
  }
  static unprocessable(message: string, code = 'UNPROCESSABLE', details?: AppError['details']) {
    return new AppError(422, message, code, details);
  }
  static tooMany(message = 'Too many requests, please try again later', code = 'RATE_LIMIT_EXCEEDED') {
    return new AppError(429, message, code);
  }
}
