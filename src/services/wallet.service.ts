import { randomUUID } from 'crypto';
import { Wallet } from '../models/wallet.model';
import { Transaction } from '../models/transaction.model';
import type { Currency } from '../config/currencies';
import { AppError } from '../utils/AppError';
import { runInTransaction } from '../utils/transaction';
import { toMajor } from '../utils/money';
import * as fx from './exchangeRate.service';

export async function getWalletOrThrow(userId: string) {
  const wallet = await Wallet.findOne({ user: userId });
  if (!wallet) throw AppError.notFound('Wallet not found', 'WALLET_NOT_FOUND');
  return wallet;
}

export async function getBalance(userId: string, displayCurrency?: Currency) {
  const wallet = await getWalletOrThrow(userId);
  const base = {
    walletNumber: wallet.walletNumber,
    currency: wallet.currency,
    balance: toMajor(wallet.balance),
    status: wallet.status,
  };
  if (!displayCurrency || displayCurrency === wallet.currency) return base;

  const { amount, rate } = await fx.convert(wallet.balance, wallet.currency as Currency, displayCurrency);
  return { ...base, converted: { currency: displayCurrency, balance: toMajor(amount), rate } };
}

/** Changes the wallet's default currency, converting the existing balance at the current rate. */
export async function changeCurrency(userId: string, newCurrency: Currency) {
  const wallet = await getWalletOrThrow(userId);
  if (wallet.status !== 'active') throw AppError.unprocessable('Wallet is not active', 'WALLET_INACTIVE');
  if (wallet.currency === newCurrency) {
    throw AppError.badRequest('Wallet already uses this currency', 'CURRENCY_UNCHANGED');
  }

  const oldCurrency = wallet.currency as Currency;
  const { amount: newBalance, rate } = await fx.convert(wallet.balance, oldCurrency, newCurrency);
  const usd = (await fx.convert(wallet.balance, oldCurrency, 'USD')).amount;

  return runInTransaction(async (session) => {
    // Optimistic guard: fails if balance/currency changed since we read it.
    const updated = await Wallet.findOneAndUpdate(
      { _id: wallet._id, currency: oldCurrency, balance: wallet.balance },
      { currency: newCurrency, balance: newBalance },
      { new: true, session },
    );
    if (!updated) {
      throw AppError.conflict('Wallet changed while converting. Please retry.', 'WALLET_CONCURRENT_MODIFICATION');
    }
    await Transaction.create(
      [
        {
          user: userId,
          wallet: wallet._id,
          type: 'CONVERSION',
          direction: 'neutral',
          amount: newBalance,
          currency: newCurrency,
          originalAmount: wallet.balance,
          originalCurrency: oldCurrency,
          exchangeRate: rate,
          amountUsd: usd,
          balanceAfter: newBalance,
          reference: randomUUID(),
          description: `Wallet currency changed from ${oldCurrency} to ${newCurrency}`,
        },
      ],
      { session },
    );
    return {
      walletNumber: updated.walletNumber,
      currency: updated.currency,
      balance: toMajor(updated.balance),
      previousCurrency: oldCurrency,
      exchangeRate: rate,
    };
  });
}
