import { z } from 'zod';
import {
  ERROR_CODE,
  ERROR_MESSAGE,
  PASSWORD_RESET_STATUS,
} from '../constants';

const REQUIRED_MSG = ERROR_MESSAGE[ERROR_CODE.VALIDATION_REQUIRED];

export const createPasswordResetRequestSchema = z.object({
  username: z
    .string({ required_error: REQUIRED_MSG })
    .trim()
    .min(1, REQUIRED_MSG)
    .max(50, 'Username maksimal 50 karakter.'),
  note: z
    .string()
    .trim()
    .max(200, 'Keterangan maksimal 200 karakter.')
    .optional(),
});

export const listPasswordResetRequestsQuerySchema = z.object({
  status: z
    .enum([PASSWORD_RESET_STATUS.MENUNGGU, PASSWORD_RESET_STATUS.SELESAI])
    .default(PASSWORD_RESET_STATUS.MENUNGGU),
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
});

export const loginHistoryQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((v) => v === 7 || v === 30 || v === 90, {
      message: 'Periode harus 7, 30, atau 90 hari.',
    })
    .default(30),
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreatePasswordResetRequestInput = z.infer<
  typeof createPasswordResetRequestSchema
>;
export type ListPasswordResetRequestsQuery = z.infer<
  typeof listPasswordResetRequestsQuerySchema
>;
export type LoginHistoryQuery = z.infer<typeof loginHistoryQuerySchema>;