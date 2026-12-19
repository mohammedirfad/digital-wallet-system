import { z } from 'zod';
import { env } from '../config/env';
import { FALLBACK_RATES, SUPPORTED_CURRENCIES, type Currency, type Rates } from '../config/currencies';
import { convertMinor, type Conversion } from '../utils/money';
import { logger } from '../utils/logger';

interface RateSnapshot {
  rates: Rates;
  source: 'live' | 'static';
  asOf: Date;
}

const liveSchema = z.object({ rates: z.record(z.number().positive()) });
let cache: { snapshot: RateSnapshot; expiresAt: number } | null = null;

export async function getRates(): Promise<RateSnapshot> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.snapshot;

  if (env.EXCHANGE_RATE_API_URL) {
    try {
      const res = await fetch(env.EXCHANGE_RATE_API_URL, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { rates } = liveSchema.parse(await res.json());
      const picked = {} as Rates;
      for (const c of SUPPORTED_CURRENCIES) {
        const r = c === 'USD' ? 1 : rates[c];
        if (!r) throw new Error(`Missing rate for ${c}`);
        picked[c] = r;
      }
      const snapshot: RateSnapshot = { rates: picked, source: 'live', asOf: new Date() };
      cache = { snapshot, expiresAt: now + env.EXCHANGE_RATE_TTL_MINUTES * 60_000 };
      return snapshot;
    } catch (err) {
      logger.warn({ err }, 'Live exchange rates unavailable, using static fallback');
    }
  }

  const snapshot: RateSnapshot = { rates: FALLBACK_RATES, source: 'static', asOf: new Date() };
  // Short cache on fallback so live source is retried soon
  cache = { snapshot, expiresAt: now + (env.EXCHANGE_RATE_API_URL ? 60_000 : env.EXCHANGE_RATE_TTL_MINUTES * 60_000) };
  return snapshot;
}

export async function convert(minor: number, from: Currency, to: Currency): Promise<Conversion> {
  const { rates } = await getRates();
  return convertMinor(minor, from, to, rates);
}
