import { Schema, model } from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../config/currencies';

export const TRANSACTION_TYPES = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT', 'CONVERSION'] as const;
export const DIRECTIONS = ['credit', 'debit', 'neutral'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/** Types initiated by the user that count towards daily limits and fraud velocity checks. */
export const COUNTED_TYPES: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER_OUT'];

const transactionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    wallet: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    direction: { type: String, enum: DIRECTIONS, required: true },
    status: { type: String, enum: ['completed'], default: 'completed' },
    /** Amount in the wallet's currency (minor units). */
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: SUPPORTED_CURRENCIES, required: true },
    /** What the caller originally asked for (may be another currency). */
    originalAmount: { type: Number, required: true },
    originalCurrency: { type: String, enum: SUPPORTED_CURRENCIES, required: true },
    exchangeRate: { type: Number, required: true, default: 1 },
    /** USD equivalent (minor units) used for limits and fraud rules. */
    amountUsd: { type: Number, required: true, default: 0 },
    balanceAfter: { type: Number, required: true },
    /** Shared by both legs of a transfer. */
    reference: { type: String, required: true, index: true },
    description: { type: String, maxlength: 200, default: '' },
    counterparty: {
      user: { type: Schema.Types.ObjectId, ref: 'User' },
      walletNumber: String,
      name: String,
    },
    idempotencyKey: { type: String },
    /** Hash of operation + normalized request fields for safe idempotency replay. */
    idempotencyFingerprint: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

transactionSchema.index({ user: 1, createdAt: -1 });
transactionSchema.index({ user: 1, type: 1, createdAt: -1 });
transactionSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Transaction = model('Transaction', transactionSchema);
