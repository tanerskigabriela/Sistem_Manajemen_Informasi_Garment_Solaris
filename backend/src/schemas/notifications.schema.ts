import { z } from 'zod';

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid('Format ID notifikasi tidak valid.'),
});

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
  unread: z
    .enum(['true', 'false', '1', '0'])
    .transform((v) => v === 'true' || v === '1')
    .optional(),
  since: z
    .string()
    .datetime({ offset: true, message: 'Format waktu since tidak valid.' })
    .optional(),
});

export type NotificationIdParams = z.infer<typeof notificationIdParamsSchema>;
export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
