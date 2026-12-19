import { z } from 'zod';
import { currencySchema, objectIdSchema } from './common';
import { DIRECTIONS, TRANSACTION_TYPES } from '../models/transaction.model';

export const amountSchema = z
  .number({ required_error: 'amount is required', invalid_type_error: 'amount must be a number' })
  .positive('amount must be greater than 0')
  .max(1_000_000, 'amount exceeds the maximum allowed per transaction')
  .multipleOf(0.01, 'amount must have at most 2 decimal places');

const descriptionSchema = z.string().trim().max(200).optional();

export const fundSchema = z
  .object({ amount: amountSchema, currency: currencySchema.optional(), description: descriptionSchema })
  .strict();

export const transferSchema = z
  .object({
    recipientEmail: z.string().trim().toLowerCase().email().optional(),
    recipientWalletNumber: z.string().trim().regex(/^WLT\d{12}$/, 'Invalid wallet number').optional(),
    amount: amountSchema,
    currency: currencySchema.optional(),
    description: descriptionSchema,
  })
  .strict()
  .refine((d) => Boolean(d.recipientEmail) !== Boolean(d.recipientWalletNumber), {
    message: 'Provide exactly one of recipientEmail or recipientWalletNumber',
    path: ['recipientEmail'],
  });

export const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: z.enum(TRANSACTION_TYPES).optional(),
    direction: z.enum(DIRECTIONS).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be before `to`', path: ['from'] });

export const idParamSchema = z.object({ id: objectIdSchema }).strict();

export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/, 'Idempotency-Key must be 8-64 chars: letters, digits, _ or -');

export type FundInput = z.infer<typeof fundSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
