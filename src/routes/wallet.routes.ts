import { Router } from 'express';
import * as ctrl from '../controllers/wallet.controller';
import { authenticate } from '../middlewares/authenticate';
import { userLimiters } from '../middlewares/rateLimiter';
import { validate } from '../middlewares/validate';
import { balanceQuerySchema, updateCurrencySchema } from '../validators/wallet.validator';

const router = Router();
router.use(authenticate, ...userLimiters);

router.get('/', validate({ query: balanceQuerySchema }), ctrl.getBalance);
router.patch('/currency', validate({ body: updateCurrencySchema }), ctrl.updateCurrency);

export default router;
