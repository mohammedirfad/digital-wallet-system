import { z } from 'zod';
import { currencySchema } from './common';

const emailSchema = z.string().trim().toLowerCase().email('Invalid email address').max(254);
const passwordBaseSchema = z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters');

const passwordSchema = passwordBaseSchema
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/\d/, 'Password must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain a special character');

const nameSchema = z
  .string()
  .trim()
  .min(2)
  .max(50)
  .regex(/^[\p{L}\p{M} ]+$/u, 'Name can contain letters and spaces only');

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    currency: currencySchema.default('USD'),
  })
  .strict();

export const loginSchema = z
  .object({ email: emailSchema, password: passwordBaseSchema })
  .strict();

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(2048).optional() }).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
