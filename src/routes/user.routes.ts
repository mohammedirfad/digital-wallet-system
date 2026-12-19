import { Router } from 'express';
import { me } from '../controllers/user.controller';
import { authenticate } from '../middlewares/authenticate';
import { userLimiters } from '../middlewares/rateLimiter';

const router = Router();
router.get('/me', authenticate, ...userLimiters, me);
export default router;
