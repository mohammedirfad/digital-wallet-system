import type { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';

const build = (windowMs: number, limit: number, message: string, keyByUser = false) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => (keyByUser && req.user ? `u:${req.user.id}` : `ip:${req.ip}`),
    handler: (_req, _res, next) => next(AppError.tooMany(message)),
  });

/** Coarse protection for every request (by IP). */
export const ipLimiter = build(15 * 60_000, env.IP_RATE_LIMIT_PER_15MIN, 'Too many requests from this IP, slow down.');

/** Brute-force protection on register/login/refresh (by IP). */
export const authLimiter = build(15 * 60_000, env.AUTH_RATE_LIMIT_PER_15MIN, 'Too many authentication attempts, try again later.');

/** Per-user limits (must run AFTER authenticate). */
export const userPerMinute = build(60_000, env.RATE_LIMIT_PER_MINUTE, `Rate limit exceeded: max ${env.RATE_LIMIT_PER_MINUTE} requests per minute.`, true);
export const userPerHour = build(3_600_000, env.RATE_LIMIT_PER_HOUR, `Rate limit exceeded: max ${env.RATE_LIMIT_PER_HOUR} requests per hour.`, true);

/** Tighter throttle for money-moving endpoints. */
export const transactionLimiter = build(60_000, env.TXN_RATE_LIMIT_PER_MINUTE, `Too many transactions: max ${env.TXN_RATE_LIMIT_PER_MINUTE} per minute.`, true);

export const userLimiters = [userPerMinute, userPerHour];
