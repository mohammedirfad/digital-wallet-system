import { Router } from 'express';
import * as ctrl from '../controllers/auth.controller';
import { authenticate } from '../middlewares/authenticate';
import { authLimiter } from '../middlewares/rateLimiter';
import { validate } from '../middlewares/validate';
import { loginSchema, refreshSchema, registerSchema } from '../validators/auth.validator';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), ctrl.register);
router.post('/login', authLimiter, validate({ body: loginSchema }), ctrl.login);
router.post('/refresh', authLimiter, validate({ body: refreshSchema }), ctrl.refresh);
router.post('/logout', validate({ body: refreshSchema }), ctrl.logout);
router.post('/logout-all', authenticate, ctrl.logoutAll);

export default router;
