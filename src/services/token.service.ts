import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { RefreshToken } from '../models/refreshToken.model';
import { User } from '../models/user.model';
import { AppError } from '../utils/AppError';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

interface AccessPayload extends jwt.JwtPayload {
  sub: string;
  tv: number;
  typ: 'access';
}
interface RefreshPayload extends jwt.JwtPayload {
  sub: string;
  jti: string;
  fam: string;
  tv: number;
  typ: 'refresh';
}

const baseVerify = { algorithms: ['HS256' as const], issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE };
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export function signAccessToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ typ: 'access', tv: tokenVersion }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, baseVerify) as AccessPayload;
  if (payload.typ !== 'access' || !payload.sub) throw AppError.unauthorized('Invalid token type', 'INVALID_TOKEN');
  return payload;
}

async function signRefreshToken(userId: string, tokenVersion: number, family: string, meta: ClientMeta) {
  const jti = randomUUID();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_IN_DAYS * 86_400_000);
  const token = jwt.sign({ typ: 'refresh', tv: tokenVersion, fam: family }, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    jwtid: jti,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    expiresIn: `${env.JWT_REFRESH_EXPIRES_IN_DAYS}d` as SignOptions['expiresIn'],
  });
  await RefreshToken.create({
    user: userId,
    jti,
    family,
    tokenHash: sha256(token),
    expiresAt,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  return { token, jti };
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number; // seconds
}

function buildPair(accessToken: string, refreshToken: string): TokenPair {
  const decoded = jwt.decode(accessToken) as jwt.JwtPayload;
  return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: (decoded.exp ?? 0) - (decoded.iat ?? 0) };
}

export async function issueTokenPair(userId: string, tokenVersion: number, meta: ClientMeta): Promise<TokenPair> {
  const { token } = await signRefreshToken(userId, tokenVersion, randomUUID(), meta);
  return buildPair(signAccessToken(userId, tokenVersion), token);
}

/** Verifies, rotates (one-time use) and returns a fresh pair. Detects refresh token reuse. */
export async function rotateRefreshToken(token: string, meta: ClientMeta): Promise<TokenPair> {
  const invalid = () => AppError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');

  let payload: RefreshPayload;
  try {
    payload = jwt.verify(token, env.JWT_REFRESH_SECRET, baseVerify) as RefreshPayload;
  } catch {
    throw invalid();
  }
  if (payload.typ !== 'refresh' || !payload.jti || !payload.fam) throw invalid();

  // Atomically claim the token: only one concurrent request can win.
  const claimed = await RefreshToken.findOneAndUpdate(
    { jti: payload.jti, user: payload.sub, revokedAt: null, expiresAt: { $gt: new Date() } },
    { revokedAt: new Date() },
  );

  if (!claimed) {
    const existing = await RefreshToken.findOne({ jti: payload.jti });
    if (existing?.revokedAt) {
      // A rotated/revoked token was presented again => likely stolen. Kill the whole family.
      await RefreshToken.updateMany({ family: existing.family, revokedAt: null }, { revokedAt: new Date() });
      throw AppError.unauthorized('Refresh token reuse detected. Please log in again.', 'REFRESH_TOKEN_REUSED');
    }
    throw invalid();
  }

  const stored = Buffer.from(claimed.tokenHash);
  const presented = Buffer.from(sha256(token));
  if (stored.length !== presented.length || !timingSafeEqual(stored, presented)) throw invalid();

  const user = await User.findById(payload.sub).select('isActive tokenVersion');
  if (!user || !user.isActive || user.tokenVersion !== payload.tv) throw invalid();

  const next = await signRefreshToken(String(user._id), user.tokenVersion, payload.fam, meta);
  await RefreshToken.updateOne({ jti: claimed.jti }, { replacedByJti: next.jti });
  return buildPair(signAccessToken(String(user._id), user.tokenVersion), next.token);
}

export async function revokeRefreshToken(token: string): Promise<void> {
  try {
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, baseVerify) as RefreshPayload;
    await RefreshToken.updateMany({ family: payload.fam, revokedAt: null }, { revokedAt: new Date() });
  } catch {
    /* logout is idempotent: an invalid/expired token is already unusable */
  }
}

export async function revokeAllForUser(userId: string): Promise<void> {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });
}
