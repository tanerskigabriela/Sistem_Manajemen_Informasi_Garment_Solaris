import { rateLimit } from 'express-rate-limit';
import { ERROR_CODE, ERROR_MESSAGE } from '../constants';

function createRateLimitResponse(message?: string) {
  return {
    status: 'error' as const,
    error_code: ERROR_CODE.SYS_RATE_LIMITED,
    message: message ?? ERROR_MESSAGE[ERROR_CODE.SYS_RATE_LIMITED],
  };
}

/**
 * Pembatasan percobaan login per IP (melengkapi mekanisme lockout 5x per akun di DB).
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  limit: 15,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: createRateLimitResponse(
    'Terlalu banyak percobaan login dari alamat IP ini. Silakan coba lagi dalam 15 menit.',
  ),
});

/**
 * Pembatasan permintaan reset password publik per IP (SCR-19).
 */
export const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: createRateLimitResponse(
    'Terlalu banyak permintaan reset password. Silakan coba lagi dalam 15 menit.',
  ),
});
