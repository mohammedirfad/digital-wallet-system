import { Router } from 'express';
import * as ctrl from '../controllers/transaction.controller';
import { authenticate } from '../middlewares/authenticate';
import { transactionLimiter, userLimiters } from '../middlewares/rateLimiter';
import { validate } from '../middlewares/validate';
import { fundSchema, idParamSchema, listQuerySchema, transferSchema } from '../validators/transaction.validator';

const router = Router();
router.use(authenticate, ...userLimiters);

router.post('/deposit', transactionLimiter, validate({ body: fundSchema }), ctrl.deposit);
router.post('/withdraw', transactionLimiter, validate({ body: fundSchema }), ctrl.withdraw);
router.post('/transfer', transactionLimiter, validate({ body: transferSchema }), ctrl.transfer);

router.get('/', validate({ query: listQuerySchema }), ctrl.list);
router.get('/:id', validate({ params: idParamSchema }), ctrl.getOne);

export default router;
