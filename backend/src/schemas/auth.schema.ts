import { z } from 'zod';
import { ACCESS_TYPE, ERROR_CODE, ERROR_MESSAGE } from '../constants';

const REQUIRED_MSG = ERROR_MESSAGE[ERROR_CODE.VALIDATION_REQUIRED];

export const loginSchema = z.object({
  username: z.string({ required_error: REQUIRED_MSG }).trim().min(1, REQUIRED_MSG),
  password: z.string({ required_error: REQUIRED_MSG }).min(1, REQUIRED_MSG),
  access: z.enum([ACCESS_TYPE.RSI, ACCESS_TYPE.SMBD], {
    required_error: REQUIRED_MSG,
    invalid_type_error: 'Jenis akses harus RSI atau SMBD.',
  }),
});

export const changePasswordSchema = z
  .object({
    current_password: z
      .string({ required_error: REQUIRED_MSG })
      .min(1, REQUIRED_MSG),
    new_password: z
      .string({ required_error: REQUIRED_MSG })
      .min(8, 'Password baru minimal 8 karakter.')
      .max(72, 'Password baru maksimal 72 karakter.'),
    confirm_password: z
      .string({ required_error: REQUIRED_MSG })
      .min(1, REQUIRED_MSG),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: 'Konfirmasi password baru tidak sama.',
    path: ['confirm_password'],
  })
  .refine((data) => data.new_password !== data.current_password, {
    message: 'Password baru tidak boleh sama dengan password lama.',
    path: ['new_password'],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;