import { randomInt } from 'crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { User } from '../models/user.model';
import { Wallet } from '../models/wallet.model';
import type { LoginInput, RegisterInput } from '../validators/auth.validator';
import { AppError } from '../utils/AppError';
import { runInTransaction } from '../utils/transaction';
import { toMajor } from '../utils/money';
import * as tokens from './token.service';
import type { ClientMeta } from './token.service';

// Used to equalise timing when the email does not exist (prevents user enumeration by timing)
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', env.BCRYPT_ROUNDS);

export const generateWalletNumber = () => `WLT${randomInt(0, 1_000_000_000_000).toString().padStart(12, '0')}`;

export const serializeWallet = (w: { walletNumber: string; currency: string; balance: number; status: string }) => ({
  walletNumber: w.walletNumber,
  currency: w.currency,
  balance: toMajor(w.balance),
  status: w.status,
});

export async function register(input: RegisterInput, meta: ClientMeta) {
  if (await User.exists({ email: input.email })) {
    throw AppError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
  }
  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  const { user, wallet } = await runInTransaction(async (session) => {
    const [user] = await User.create([{ name: input.name, email: input.email, password: passwordHash }], { session });
    const [wallet] = await Wallet.create(
      [{ user: user._id, walletNumber: generateWalletNumber(), currency: input.currency, balance: 0 }],
      { session },
    );
    return { user, wallet };
  });

  const pair = await tokens.issueTokenPair(String(user._id), user.tokenVersion, meta);
  return { user, wallet: serializeWallet(wallet), tokens: pair };
}

export async function login(input: LoginInput, meta: ClientMeta) {
  const user = await User.findOne({ email: input.email }).select('+password');
  if (!user) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }
  if (!user.isActive) throw AppError.forbidden('This account has been disabled', 'ACCOUNT_DISABLED');

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new AppError(423, 'Account temporarily locked due to repeated failed logins. Try again later.', 'ACCOUNT_LOCKED');
  }

  const ok = await bcrypt.compare(input.password, user.password);
  if (!ok) {
    const updated = await User.findByIdAndUpdate(user._id, { $inc: { failedLoginAttempts: 1 } }, { new: true });
    if (updated && updated.failedLoginAttempts >= env.MAX_LOGIN_ATTEMPTS) {
      await User.updateOne(
        { _id: user._id },
        { failedLoginAttempts: 0, lockUntil: new Date(Date.now() + env.LOCK_MINUTES * 60_000) },
      );
    }
    throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  await User.updateOne({ _id: user._id }, { failedLoginAttempts: 0, lockUntil: null, lastLoginAt: new Date() });
  const wallet = await Wallet.findOne({ user: user._id });
  const pair = await tokens.issueTokenPair(String(user._id), user.tokenVersion, meta);
  return { user, wallet: wallet ? serializeWallet(wallet) : null, tokens: pair };
}

export const refresh = (refreshToken: string, meta: ClientMeta) => tokens.rotateRefreshToken(refreshToken, meta);

export const logout = (refreshToken: string | undefined) =>
  refreshToken ? tokens.revokeRefreshToken(refreshToken) : Promise.resolve();

export async function logoutAll(userId: string) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } }); // kills all access tokens
  await tokens.revokeAllForUser(userId);
}
