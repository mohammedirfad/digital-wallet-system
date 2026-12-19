import type { CookieOptions, Request, Response } from 'express';
import { env, isProd } from '../config/env';
import * as authService from '../services/auth.service';
import type { ClientMeta, TokenPair } from '../services/token.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';

const COOKIE = 'refreshToken';
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: env.JWT_REFRESH_EXPIRES_IN_DAYS * 86_400_000,
};

const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.get('user-agent')?.slice(0, 255) });
const setRefreshCookie = (res: Response, t: TokenPair) => res.cookie(COOKIE, t.refreshToken, cookieOptions);

export const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body, meta(req));
  setRefreshCookie(res, result.tokens);
  sendSuccess(res, result, 'Registration successful', 201);
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, meta(req));
  setRefreshCookie(res, result.tokens);
  sendSuccess(res, result, 'Login successful');
});

export const refresh = asyncHandler(async (req, res) => {
  const token: string | undefined = req.body?.refreshToken ?? req.cookies?.[COOKIE];
  if (!token) throw AppError.unauthorized('Refresh token is required', 'REFRESH_TOKEN_MISSING');
  const pair = await authService.refresh(token, meta(req));
  setRefreshCookie(res, pair);
  sendSuccess(res, { tokens: pair }, 'Token refreshed');
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.body?.refreshToken ?? req.cookies?.[COOKIE]);
  res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
  sendSuccess(res, null, 'Logged out');
});

export const logoutAll = asyncHandler(async (req, res) => {
  await authService.logoutAll(req.user!.id);
  res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
  sendSuccess(res, null, 'Logged out from all devices');
});
