import mongoose, { type ClientSession } from 'mongoose';
import { env } from '../config/env';

/**
 * Runs fn inside a MongoDB transaction (automatic retry on transient errors).
 * With USE_TRANSACTIONS=false (standalone mongod, dev only) fn runs without a session.
 */
export async function runInTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
  if (!env.USE_TRANSACTIONS) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
