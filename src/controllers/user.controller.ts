import { User } from '../models/user.model';
import { Wallet } from '../models/wallet.model';
import { serializeWallet } from '../services/auth.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';

export const me = asyncHandler(async (req, res) => {
  const [user, wallet] = await Promise.all([User.findById(req.user!.id), Wallet.findOne({ user: req.user!.id })]);
  if (!user) throw AppError.notFound('User not found', 'USER_NOT_FOUND');
  sendSuccess(res, { user, wallet: wallet ? serializeWallet(wallet) : null }, 'Authenticated user');
});
