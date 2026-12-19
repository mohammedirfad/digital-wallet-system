import type { RequestHandler } from 'express';
import { User } from '../models/user.model';
import { verifyAccessToken } from '../services/token.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Bearer access-token guard. Checks: header format, signature/alg/issuer/audience/expiry,
 * token type, user still exists & active, and tokenVersion (revocation after logout-all).
 */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.get('authorization');
  if (!header) throw AppError.unauthorized('Authorization header is missing', 'TOKEN_MISSING');

  const [scheme, token, ...rest] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length) {
    throw AppError.unauthorized('Authorization header must be: Bearer <token>', 'TOKEN_MALFORMED');
  }

  const payload = verifyAccessToken(token); // throws JsonWebTokenError / TokenExpiredError -> 401

  const user = await User.findById(payload.sub).select('email isActive tokenVersion').lean();
  if (!user) throw AppError.unauthorized('User no longer exists', 'INVALID_TOKEN');
  if (!user.isActive) throw AppError.forbidden('This account has been disabled', 'ACCOUNT_DISABLED');
  if (user.tokenVersion !== payload.tv) throw AppError.unauthorized('Token has been revoked', 'TOKEN_REVOKED');

  req.user = { id: String(user._id), email: user.email };
  next();
});
