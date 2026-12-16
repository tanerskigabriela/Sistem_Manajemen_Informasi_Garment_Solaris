import { Router } from 'express';
import { ROLE } from '../constants';
import {
  createPasswordResetRequest,
  getMyLoginHistory,
  listPasswordResetRequests,
} from '../controllers/password-reset.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { passwordResetRateLimiter } from '../middlewares/rate-limit';
import { validate } from '../middlewares/validate';
import {
  createPasswordResetRequestSchema,
  listPasswordResetRequestsQuerySchema,
  loginHistoryQuerySchema,
} from '../schemas/password-reset.schema';

const router = Router();

// Publik — SCR-19 (TSD 3.3.4)
router.post(
  '/auth/password-reset-requests',
  passwordResetRateLimiter,
  validate(createPasswordResetRequestSchema),
  createPasswordResetRequest,
);

// Khusus ADMIN — Daftar permintaan reset (TSD 3.3.12)
router.get(
  '/password-reset-requests',
  authenticate,
  authorize(ROLE.ADMIN),
  validate({ query: listPasswordResetRequestsQuerySchema }),
  listPasswordResetRequests,
);

// Semua yang login — SCR-21 Riwayat Login Saya (TSD 3.3.6)
router.get(
  '/me/login-history',
  authenticate,
  validate({ query: loginHistoryQuerySchema }),
  getMyLoginHistory,
);

export default router;