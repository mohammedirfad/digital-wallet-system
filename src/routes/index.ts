import { Router } from 'express';
import { exchangeRates } from '../controllers/wallet.controller';
import { authenticate } from '../middlewares/authenticate';
import { userLimiters } from '../middlewares/rateLimiter';
import authRoutes from './auth.routes';
import transactionRoutes from './transaction.routes';
import userRoutes from './user.routes';
import walletRoutes from './wallet.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/wallet', walletRoutes);
router.use('/transactions', transactionRoutes);
router.get('/exchange-rates', authenticate, ...userLimiters, exchangeRates);

export default router;
