import { toMajor } from './money';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serializeTransaction(t: any) {
  return {
    id: String(t._id),
    reference: t.reference,
    type: t.type,
    direction: t.direction,
    status: t.status,
    amount: toMajor(t.amount),
    currency: t.currency,
    originalAmount: toMajor(t.originalAmount),
    originalCurrency: t.originalCurrency,
    exchangeRate: t.exchangeRate,
    balanceAfter: toMajor(t.balanceAfter),
    description: t.description,
    counterparty: t.counterparty?.walletNumber
      ? { name: t.counterparty.name, walletNumber: t.counterparty.walletNumber }
      : null,
    timestamp: t.createdAt,
  };
}
