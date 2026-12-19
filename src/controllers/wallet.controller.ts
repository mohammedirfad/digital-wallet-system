import type { Currency } from '../config/currencies';
import * as walletService from '../services/wallet.service';
import { getRates } from '../services/exchangeRate.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/response';

export const getBalance = asyncHandler(async (req, res) => {
  const currency = req.query.currency as Currency | undefined;
  sendSuccess(res, await walletService.getBalance(req.user!.id, currency), 'Wallet balance');
});

export const updateCurrency = asyncHandler(async (req, res) => {
  sendSuccess(res, await walletService.changeCurrency(req.user!.id, req.body.currency), 'Wallet currency updated');
});

export const exchangeRates = asyncHandler(async (_req, res) => {
  const { rates, source, asOf } = await getRates();
  sendSuccess(res, { base: 'USD', rates, source, asOf }, 'Exchange rates');
});
