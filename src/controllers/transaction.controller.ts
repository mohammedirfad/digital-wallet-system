import type { Request, Response } from 'express';
import * as txnService from '../services/transaction.service';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';
import { serializeTransaction } from '../utils/serializers';
import { idempotencyKeySchema, type ListQuery } from '../validators/transaction.validator';

function getIdempotencyKey(req: Request): string | undefined {
  const raw = req.get('idempotency-key');
  if (raw === undefined) return undefined;
  const parsed = idempotencyKeySchema.safeParse(raw);
  if (!parsed.success) throw AppError.badRequest(parsed.error.issues[0].message, 'INVALID_IDEMPOTENCY_KEY');
  return parsed.data;
}

function respond(res: Response, result: { transaction: unknown; replayed: boolean }, message: string) {
  if (result.replayed) res.setHeader('Idempotent-Replayed', 'true');
  return sendSuccess(
    res,
    { transaction: serializeTransaction(result.transaction) },
    result.replayed ? `${message} (replayed from idempotency key)` : message,
    result.replayed ? 200 : 201,
  );
}

export const deposit = asyncHandler(async (req, res) =>
  respond(res, await txnService.deposit(req.user!.id, req.body, getIdempotencyKey(req)), 'Funds added'));

export const withdraw = asyncHandler(async (req, res) =>
  respond(res, await txnService.withdraw(req.user!.id, req.body, getIdempotencyKey(req)), 'Withdrawal successful'));

export const transfer = asyncHandler(async (req, res) =>
  respond(res, await txnService.transfer(req.user!.id, req.body, getIdempotencyKey(req)), 'Transfer successful'));

export const list = asyncHandler(async (req, res) => {
  const { items, pagination } = await txnService.list(req.user!.id, req.query as unknown as ListQuery);
  sendSuccess(res, items, 'Transaction history', 200, { pagination });
});

export const getOne = asyncHandler(async (req, res) =>
  sendSuccess(res, await txnService.getById(req.user!.id, req.params.id), 'Transaction'));
