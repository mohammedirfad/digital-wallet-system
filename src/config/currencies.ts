export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AED', 'CAD', 'AUD', 'SGD'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];
export type Rates = Record<Currency, number>;

/** Static fallback rates: units of currency per 1 USD. Replace via EXCHANGE_RATE_API_URL for live rates. */
export const FALLBACK_RATES: Rates = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 88.0,
  AED: 3.6725,
  CAD: 1.36,
  AUD: 1.52,
  SGD: 1.34,
};
