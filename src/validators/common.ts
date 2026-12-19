import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from '../config/currencies';

export const currencySchema = z.enum(SUPPORTED_CURRENCIES, {
  errorMap: () => ({ message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}` }),
});

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
