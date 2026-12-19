import { createHash, randomUUID } from 'crypto';
import type { ClientSession, FilterQuery } from 'mongoose';
import { Transaction } from '../models/transaction.model';
import { User } from '../models/user.model';
import { Wallet } from '../models/wallet.model';
import type { Currency } from '../config/currencies';
import { env } from '../config/env';
import { AppError } from '../utils/AppError';
import { runInTransaction } from '../utils/transaction';
import { toMinor } from '../utils/money';
import { serializeTransaction } from '../utils/serializers';
import type { FundInput, ListQuery, TransferInput } from '../validators/transaction.validator';
import * as fx from './exchangeRate.service';
import { enforceTransactionPolicies } from './fraud.service';
import { getWalletOrThrow } from './wallet.service';
import { logger } from '../utils/logger';

type WalletDoc = Awaited<ReturnType<typeof getWalletOrThrow>>;
type TxnDoc = Awaited<ReturnType<typeof Transaction.findOne>>;

// ---------- helpers ----------

const isDuplicateKey = (e: unknown) => (e as { code?: number })?.code === 11000;

function assertWalletActive(wallet: WalletDoc, label = 'Wallet') {
  if (wallet.status !== 'active') throw AppError.unprocessable(`${label} is not active`, 'WALLET_INACTIVE');
}

async function findReplay(userId: string, key?: string) {
  return key ? Transaction.findOne({ user: userId, idempotencyKey: key }) : null;
}

function requestFingerprint(operation: 'deposit' | 'withdraw' | 'transfer', input: FundInput | TransferInput) {
  const request = {
    operation,
    amount: input.amount,
    currency: input.currency ?? null,
    description: input.description ?? '',
    recipientEmail: 'recipientEmail' in input ? input.recipientEmail ?? null : null,
    recipientWalletNumber: 'recipientWalletNumber' in input ? input.recipientWalletNumber ?? null : null,
  };
  return createHash('sha256').update(JSON.stringify(request)).digest('hex');
}

async function replayOrConflict(
  existing: NonNullable<TxnDoc>,
  fingerprint: string,
  operation: 'deposit' | 'withdraw' | 'transfer',
  input: FundInput | TransferInput,
) {
  let sameRequest = existing.idempotencyFingerprint === fingerprint;

  // Validate older ledger entries that predate fingerprints, so they also
  // cannot make a different action or amount appear to have succeeded.
  if (!existing.idempotencyFingerprint) {
    const expectedType = operation === 'deposit' ? 'DEPOSIT' : operation === 'withdraw' ? 'WITHDRAWAL' : 'TRANSFER_OUT';
    sameRequest =
      existing.type === expectedType &&
      existing.originalAmount === toMinor(input.amount) &&
      (!input.currency || existing.originalCurrency === input.currency) &&
      (existing.description ?? '') === (input.description ?? '');

    if (sameRequest && operation === 'transfer') {
      const transferInput = input as TransferInput;
      if (transferInput.recipientWalletNumber) {
        sameRequest = existing.counterparty?.walletNumber === transferInput.recipientWalletNumber;
      }
      if (sameRequest && transferInput.recipientEmail) {
        const recipient = await User.findOne({ email: transferInput.recipientEmail }).select('_id').lean();
        sameRequest = Boolean(recipient && String(existing.counterparty?.user) === String(recipient._id));
      }
    }
  }

  if (!sameRequest) {
    throw AppError.conflict('Idempotency-Key was already used for a different request', 'IDEMPOTENCY_KEY_REUSED');
  }
  return { transaction: existing, replayed: true };
}

/** Same key + same request => replay; reusing it for different work is rejected. */
async function withIdempotency(
  userId: string,
  key: string | undefined,
  fingerprint: string,
  operation: 'deposit' | 'withdraw' | 'transfer',
  input: FundInput | TransferInput,
  run: () => Promise<NonNullable<TxnDoc>>,
) {
  const existing = await findReplay(userId, key);
  if (existing) return replayOrConflict(existing, fingerprint, operation, input);
  try {
    return { transaction: await run(), replayed: false };
  } catch (err) {
    if (key && isDuplicateKey(err)) {
      const raced = await findReplay(userId, key);
      if (raced) return replayOrConflict(raced, fingerprint, operation, input);
    }
    throw err;
  }
}

/** Converts a requested amount into wallet currency + USD equivalent. */
async function quote(inputMajor: number, from: Currency, walletCurrency: Currency) {
  const inputMinor = toMinor(inputMajor);
  const wallet = await fx.convert(inputMinor, from, walletCurrency);
  const usd = await fx.convert(inputMinor, from, 'USD');
  if (wallet.amount < 1) throw AppError.badRequest('Amount is too small after conversion', 'AMOUNT_TOO_SMALL');
  return { inputMinor, from, walletAmount: wallet.amount, rate: wallet.rate, usd: usd.amount };
}

// ---------- operations ----------

export async function deposit(userId: string, input: FundInput, idempotencyKey?: string) {
  const fingerprint = requestFingerprint('deposit', input);
  return withIdempotency(userId, idempotencyKey, fingerprint, 'deposit', input, async () => {
    const wallet = await getWalletOrThrow(userId);
    assertWalletActive(wallet);
    const q = await quote(input.amount, (input.currency as Currency) ?? (wallet.currency as Currency), wallet.currency as Currency);
    await enforceTransactionPolicies(userId, q.usd);

    return runInTransaction(async (session) => {
      const updated = await Wallet.findOneAndUpdate(
        { _id: wallet._id, status: 'active' },
        { $inc: { balance: q.walletAmount } },
        { new: true, session },
      );
      if (!updated) throw AppError.unprocessable('Wallet is not active', 'WALLET_INACTIVE');

      const [txn] = await Transaction.create(
        [
          {
            user: userId,
            wallet: wallet._id,
            type: 'DEPOSIT',
            direction: 'credit',
            amount: q.walletAmount,
            currency: wallet.currency,
            originalAmount: q.inputMinor,
            originalCurrency: q.from,
            exchangeRate: q.rate,
            amountUsd: q.usd,
            balanceAfter: updated.balance,
            reference: randomUUID(),
            description: input.description ?? '',
            idempotencyKey,
            idempotencyFingerprint: idempotencyKey ? fingerprint : undefined,
          },
        ],
        { session },
      );
      return txn;
    });
  });
}

export async function withdraw(userId: string, input: FundInput, idempotencyKey?: string) {
  const fingerprint = requestFingerprint('withdraw', input);
  return withIdempotency(userId, idempotencyKey, fingerprint, 'withdraw', input, async () => {
    const wallet = await getWalletOrThrow(userId);
    assertWalletActive(wallet);
    const q = await quote(input.amount, (input.currency as Currency) ?? (wallet.currency as Currency), wallet.currency as Currency);
    await enforceTransactionPolicies(userId, q.usd);

    return runInTransaction(async (session) => {
      // Conditional atomic decrement: balance can never go negative, even under concurrency.
      const updated = await Wallet.findOneAndUpdate(
        { _id: wallet._id, status: 'active', balance: { $gte: q.walletAmount } },
        { $inc: { balance: -q.walletAmount } },
        { new: true, session },
      );
      if (!updated) throw insufficientFunds(wallet.balance, q.walletAmount, wallet.currency);

      const [txn] = await Transaction.create(
        [
          {
            user: userId,
            wallet: wallet._id,
            type: 'WITHDRAWAL',
            direction: 'debit',
            amount: q.walletAmount,
            currency: wallet.currency,
            originalAmount: q.inputMinor,
            originalCurrency: q.from,
            exchangeRate: q.rate,
            amountUsd: q.usd,
            balanceAfter: updated.balance,
            reference: randomUUID(),
            description: input.description ?? '',
            idempotencyKey,
            idempotencyFingerprint: idempotencyKey ? fingerprint : undefined,
          },
        ],
        { session },
      );
      return txn;
    });
  });
}

function insufficientFunds(balance: number, needed: number, currency: string) {
  return AppError.unprocessable('Insufficient funds', 'INSUFFICIENT_FUNDS', {
    availableBalance: balance / 100,
    requested: needed / 100,
    currency,
  });
}

async function resolveRecipient(input: TransferInput) {
  if (input.recipientEmail && input.recipientWalletNumber) {
    const [wallet, user] = await Promise.all([
      Wallet.findOne({ walletNumber: input.recipientWalletNumber }),
      User.findOne({ email: input.recipientEmail }),
    ]);
    if (!wallet || !user || !user.isActive) throw AppError.notFound('Recipient not found', 'RECIPIENT_NOT_FOUND');
    if (String(wallet.user) !== String(user._id)) {
      throw AppError.badRequest('recipientEmail and recipientWalletNumber must identify the same recipient', 'RECIPIENT_MISMATCH');
    }
    return { user, wallet };
  }

  if (input.recipientWalletNumber) {
    const wallet = await Wallet.findOne({ walletNumber: input.recipientWalletNumber });
    if (!wallet) throw AppError.notFound('Recipient wallet not found', 'RECIPIENT_NOT_FOUND');
    const user = await User.findById(wallet.user);
    if (!user || !user.isActive) throw AppError.notFound('Recipient wallet not found', 'RECIPIENT_NOT_FOUND');
    return { user, wallet };
  }
  const user = await User.findOne({ email: input.recipientEmail });
  if (!user || !user.isActive) throw AppError.notFound('Recipient not found', 'RECIPIENT_NOT_FOUND');
  const wallet = await Wallet.findOne({ user: user._id });
  if (!wallet) throw AppError.notFound('Recipient wallet not found', 'RECIPIENT_NOT_FOUND');
  return { user, wallet };
}

export async function transfer(userId: string, input: TransferInput, idempotencyKey?: string) {
  const fingerprint = requestFingerprint('transfer', input);
  return withIdempotency(userId, idempotencyKey, fingerprint, 'transfer', input, async () => {
    const [senderWallet, sender] = await Promise.all([getWalletOrThrow(userId), User.findById(userId)]);
    if (!sender) throw AppError.unauthorized();
    assertWalletActive(senderWallet, 'Your wallet');

    const recipient = await resolveRecipient(input);
    if (String(recipient.user._id) === userId) {
      throw AppError.badRequest('You cannot transfer funds to yourself', 'SELF_TRANSFER');
    }
    assertWalletActive(recipient.wallet, 'Recipient wallet');

    const from = (input.currency as Currency) ?? (senderWallet.currency as Currency);
    const inputMinor = toMinor(input.amount);
    const debitQ = await quote(input.amount, from, senderWallet.currency as Currency);
    const creditConv = await fx.convert(inputMinor, from, recipient.wallet.currency as Currency);
    if (creditConv.amount < 1) throw AppError.badRequest('Amount is too small after conversion', 'AMOUNT_TOO_SMALL');

    await enforceTransactionPolicies(userId, debitQ.usd);

    const reference = randomUUID();
    const rollbackNeeded = { debited: false };

    try {
      return await runInTransaction(async (session?: ClientSession) => {
        const debited = await Wallet.findOneAndUpdate(
          { _id: senderWallet._id, status: 'active', balance: { $gte: debitQ.walletAmount } },
          { $inc: { balance: -debitQ.walletAmount } },
          { new: true, session },
        );
        if (!debited) throw insufficientFunds(senderWallet.balance, debitQ.walletAmount, senderWallet.currency);
        rollbackNeeded.debited = true;

        const credited = await Wallet.findOneAndUpdate(
          { _id: recipient.wallet._id, status: 'active' },
          { $inc: { balance: creditConv.amount } },
          { new: true, session },
        );
        if (!credited) throw AppError.unprocessable('Recipient wallet is not active', 'WALLET_INACTIVE');

        const [debitTxn, ] = await Transaction.create(
          [
            {
              user: userId,
              wallet: senderWallet._id,
              type: 'TRANSFER_OUT',
              direction: 'debit',
              amount: debitQ.walletAmount,
              currency: senderWallet.currency,
              originalAmount: inputMinor,
              originalCurrency: from,
              exchangeRate: debitQ.rate,
              amountUsd: debitQ.usd,
              balanceAfter: debited.balance,
              reference,
              description: input.description ?? '',
              counterparty: { user: recipient.user._id, walletNumber: recipient.wallet.walletNumber, name: recipient.user.name },
              idempotencyKey,
              idempotencyFingerprint: idempotencyKey ? fingerprint : undefined,
            },
            {
              user: recipient.user._id,
              wallet: recipient.wallet._id,
              type: 'TRANSFER_IN',
              direction: 'credit',
              amount: creditConv.amount,
              currency: recipient.wallet.currency,
              originalAmount: inputMinor,
              originalCurrency: from,
              exchangeRate: creditConv.rate,
              amountUsd: debitQ.usd,
              balanceAfter: credited.balance,
              reference,
              description: input.description ?? '',
              counterparty: { user: sender._id, walletNumber: senderWallet.walletNumber, name: sender.name },
            },
          ],
          { session, ordered: true },
        );
        return debitTxn;
      });
    } catch (err) {
      // Dev-only fallback (USE_TRANSACTIONS=false): compensate a debit if the credit leg failed.
      if (!env.USE_TRANSACTIONS && rollbackNeeded.debited) {
        await Wallet.updateOne({ _id: senderWallet._id }, { $inc: { balance: debitQ.walletAmount } });
        logger.error({ err, reference }, 'Transfer failed after debit; compensated sender');
      }
      throw err;
    }
  });
}

export async function list(userId: string, q: ListQuery) {
  const filter: FilterQuery<unknown> = { user: userId };
  if (q.type) filter.type = q.type;
  if (q.direction) filter.direction = q.direction;
  if (q.from || q.to) {
    filter.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  }

  const [items, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Transaction.countDocuments(filter),
  ]);
  const totalPages = Math.max(Math.ceil(total / q.limit), 1);
  return {
    items: items.map(serializeTransaction),
    pagination: { page: q.page, limit: q.limit, total, totalPages, hasNext: q.page < totalPages, hasPrev: q.page > 1 },
  };
}

export async function getById(userId: string, id: string) {
  // Scoped by user => no access to other people's transactions (returns 404, not 403, to avoid leaking existence)
  const txn = await Transaction.findOne({ _id: id, user: userId }).lean();
  if (!txn) throw AppError.notFound('Transaction not found', 'TRANSACTION_NOT_FOUND');
  return serializeTransaction(txn);
}
