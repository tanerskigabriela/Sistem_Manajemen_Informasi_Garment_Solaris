import { Router } from 'express';
import {
  changePassword,
  login,
  logout,
  me,
} from '../controllers/auth.controller';
import { authenticate } from '../middlewares/authenticate';
import { loginRateLimiter } from '../middlewares/rate-limit';
import { validate } from '../middlewares/validate';
import { changePasswordSchema, loginSchema } from '../schemas/auth.schema';

const router = Router();

router.post('/auth/login', loginRateLimiter, validate(loginSchema), login);
router.post('/auth/logout', authenticate, logout);
router.post(
  '/auth/change-password',
  authenticate,
  validate(changePasswordSchema),
  changePassword,
);
router.get('/auth/me', authenticate, me);

export default router;