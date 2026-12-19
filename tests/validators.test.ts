import { describe, expect, it } from 'vitest';
import { registerSchema } from '../src/validators/auth.validator';
import { fundSchema, listQuerySchema, transferSchema } from '../src/validators/transaction.validator';

describe('auth validators', () => {
  const valid = { name: 'Jane Doe', email: ' Jane@Example.COM ', password: 'Str0ng!Pass' };

  it('normalises email and defaults currency', () => {
    const r = registerSchema.parse(valid);
    expect(r.email).toBe('jane@example.com');
    expect(r.currency).toBe('USD');
  });
  it('rejects weak passwords and unknown fields', () => {
    expect(registerSchema.safeParse({ ...valid, password: 'password' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, role: 'admin' }).success).toBe(false);
  });
  it('rejects unsupported currency', () => {
    expect(registerSchema.safeParse({ ...valid, currency: 'XYZ' }).success).toBe(false);
  });
});

describe('transaction validators', () => {
  it('accepts valid amounts, rejects bad ones', () => {
    expect(fundSchema.safeParse({ amount: 10.25 }).success).toBe(true);
    expect(fundSchema.safeParse({ amount: 0 }).success).toBe(false);
    expect(fundSchema.safeParse({ amount: -5 }).success).toBe(false);
    expect(fundSchema.safeParse({ amount: 10.123 }).success).toBe(false);
    expect(fundSchema.safeParse({ amount: '10' }).success).toBe(false);
    expect(fundSchema.safeParse({ amount: 2_000_000 }).success).toBe(false);
  });
  it('transfer needs exactly one recipient identifier', () => {
    expect(transferSchema.safeParse({ amount: 5 }).success).toBe(false);
    expect(transferSchema.safeParse({ amount: 5, recipientEmail: 'a@b.com' }).success).toBe(true);
    expect(
      transferSchema.safeParse({ amount: 5, recipientEmail: 'a@b.com', recipientWalletNumber: 'WLT123456789012' }).success,
    ).toBe(false);
  });
  it('list query coerces and caps limit', () => {
    expect(listQuerySchema.parse({ page: '2', limit: '50' })).toMatchObject({ page: 2, limit: 50 });
    expect(listQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });
});
