import { z } from 'zod';
import { ROLE } from '../constants';

const ALL_ROLE_VALUES = [
  ROLE.SUPERADMIN,
  ROLE.ADMIN,
  ROLE.PIMPINAN,
  ROLE.MARKETING,
  ROLE.PPIC,
  ROLE.SPV,
  ROLE.QC,
] as const;

export const sessionIdParamsSchema = z.object({
  id: z.string().uuid('Format ID sesi tidak valid.'),
});

export const listSessionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  role_code: z.enum(ALL_ROLE_VALUES).optional(),
});

export type SessionIdParams = z.infer<typeof sessionIdParamsSchema>;
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;