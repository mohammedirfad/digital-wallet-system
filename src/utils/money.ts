import type { Currency, Rates } from '../config/currencies';

/** All money is stored as integer minor units (cents) to avoid floating point errors. */
export const toMinor = (major: number): number => Math.round(major * 100);
export const toMajor = (minor: number): number => minor / 100;

export interface Conversion {
  amount: number; // minor units in target currency
  rate: number; // target per 1 source
}

/** Pure conversion between currencies using USD-based rates. */
export function convertMinor(minor: number, from: Currency, to: Currency, rates: Rates): Conversion {
  if (from === to) return { amount: minor, rate: 1 };
  const rate = rates[to] / rates[from];
  return { amount: Math.round(minor * rate), rate: Number(rate.toFixed(8)) };
}
