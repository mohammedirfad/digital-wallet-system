import { describe, expect, it } from 'vitest';
import { FALLBACK_RATES } from '../src/config/currencies';
import { convertMinor, toMajor, toMinor } from '../src/utils/money';

describe('money utils', () => {
  it('converts major <-> minor without float drift', () => {
    expect(toMinor(10.1)).toBe(1010);
    expect(toMinor(0.29)).toBe(29);
    expect(toMajor(1010)).toBe(10.1);
  });

  it('returns same amount for same currency', () => {
    expect(convertMinor(12345, 'USD', 'USD', FALLBACK_RATES)).toEqual({ amount: 12345, rate: 1 });
  });

  it('converts via USD-based rates', () => {
    const { amount } = convertMinor(10000, 'USD', 'EUR', FALLBACK_RATES); // $100 -> €92
    expect(amount).toBe(9200);
    const back = convertMinor(9200, 'EUR', 'USD', FALLBACK_RATES).amount;
    expect(Math.abs(back - 10000)).toBeLessThanOrEqual(1);
  });

  it('cross-converts non-USD pairs', () => {
    const { amount } = convertMinor(10000, 'EUR', 'GBP', FALLBACK_RATES);
    expect(amount).toBe(Math.round(10000 * (0.79 / 0.92)));
  });
});
