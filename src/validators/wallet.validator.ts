import { z } from 'zod';
import { currencySchema } from './common';

export const balanceQuerySchema = z.object({ currency: currencySchema.optional() }).strict();
export const updateCurrencySchema = z.object({ currency: currencySchema }).strict();
