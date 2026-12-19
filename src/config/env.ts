import 'dotenv/config';
import { z } from 'zod';

const bool = (def: 'true' | 'false') =>
  z.enum(['true', 'false']).default(def).transform((v) => v === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1),
    USE_TRANSACTIONS: bool('true'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    CORS_ORIGINS: z.string().default(''),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
    JWT_ISSUER: z.string().default('digital-wallet-api'),
    JWT_AUDIENCE: z.string().default('digital-wallet-clients'),

    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
    MAX_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
    LOCK_MINUTES: z.coerce.number().int().positive().default(15),

    DAILY_LIMIT_USD: z.coerce.number().positive().default(10000),
    HIGH_VALUE_THRESHOLD_USD: z.coerce.number().positive().default(2000),
    FRAUD_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),
    FRAUD_MAX_HIGH_VALUE: z.coerce.number().int().positive().default(3),
    FRAUD_MAX_TXNS: z.coerce.number().int().positive().default(10),

    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
    RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(1000),
    TXN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
    AUTH_RATE_LIMIT_PER_15MIN: z.coerce.number().int().positive().default(20),
    IP_RATE_LIMIT_PER_15MIN: z.coerce.number().int().positive().default(500),

    EXCHANGE_RATE_API_URL: z.string().optional().default(''),
    EXCHANGE_RATE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  })
  .refine((v) => v.JWT_ACCESS_SECRET !== v.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
    path: ['JWT_REFRESH_SECRET'],
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('❌ Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    // eslint-disable-next-line no-console
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
