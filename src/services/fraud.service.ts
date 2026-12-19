import { Types } from 'mongoose';
import { env } from '../config/env';
import { COUNTED_TYPES, Transaction } from '../models/transaction.model';
import { FraudAlert } from '../models/fraudAlert.model';
import { AppError } from '../utils/AppError';
import { toMajor, toMinor } from '../utils/money';
import { logger } from '../utils/logger';

const startOfUtcDay = () => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

/** Daily limit (UTC day) on user-initiated money movement, measured in USD equivalent. */
export async function assertWithinDailyLimit(userId: string, amountUsd: number): Promise<void> {
  const [agg] = await Transaction.aggregate<{ total: number }>([
    {
      $match: {
        user: new Types.ObjectId(userId),
        type: { $in: COUNTED_TYPES },
        createdAt: { $gte: startOfUtcDay() },
      },
    },
    { $group: { _id: null, total: { $sum: '$amountUsd' } } },
  ]);
  const used = agg?.total ?? 0;
  const limit = toMinor(env.DAILY_LIMIT_USD);

  if (used + amountUsd > limit) {
    throw AppError.unprocessable(
      `Daily transaction limit of ${env.DAILY_LIMIT_USD} USD exceeded`,
      'DAILY_LIMIT_EXCEEDED',
      {
        dailyLimitUsd: toMajor(limit),
        usedTodayUsd: toMajor(used),
        remainingUsd: toMajor(Math.max(limit - used, 0)),
        requestedUsd: toMajor(amountUsd),
      },
    );
  }
}

/**
 * Rule-based fraud screening. Blocks when, within the rolling window:
 *  - VELOCITY: too many transactions, or
 *  - HIGH_VALUE_BURST: too many high-value transactions.
 * Alerts are persisted outside any DB transaction so they survive the rejection.
 */
export async function assertNotSuspicious(userId: string, amountUsd: number): Promise<void> {
  const since = new Date(Date.now() - env.FRAUD_WINDOW_MINUTES * 60_000);
  const recent = await Transaction.find({ user: userId, type: { $in: COUNTED_TYPES }, createdAt: { $gte: since } })
    .select('amountUsd')
    .lean();

  const highValue = toMinor(env.HIGH_VALUE_THRESHOLD_USD);
  const txnCount = recent.length + 1;
  const highCount = recent.filter((t) => t.amountUsd >= highValue).length + (amountUsd >= highValue ? 1 : 0);

  let rule: 'VELOCITY' | 'HIGH_VALUE_BURST' | null = null;
  if (txnCount > env.FRAUD_MAX_TXNS) rule = 'VELOCITY';
  else if (highCount >= env.FRAUD_MAX_HIGH_VALUE) rule = 'HIGH_VALUE_BURST';
  if (!rule) return;

  const details = { windowMinutes: env.FRAUD_WINDOW_MINUTES, txnCount, highValueCount: highCount };
  await FraudAlert.create({ user: userId, rule, amountUsd, details });
  logger.warn({ userId, rule, ...details }, 'Suspicious activity blocked');

  throw AppError.forbidden(
    'Transaction blocked: suspicious activity detected. Please try again later or contact support.',
    'FRAUD_SUSPECTED',
  );
}

export async function enforceTransactionPolicies(userId: string, amountUsd: number) {
  await assertWithinDailyLimit(userId, amountUsd);
  await assertNotSuspicious(userId, amountUsd);
}
