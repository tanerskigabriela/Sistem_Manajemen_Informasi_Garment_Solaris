import { Router } from 'express';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../controllers/notifications.controller';
import { authenticate } from '../middlewares/authenticate';
import { validate } from '../middlewares/validate';
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from '../schemas/notifications.schema';

const router = Router();

router.get(
  '/notifications',
  authenticate,
  validate({ query: listNotificationsQuerySchema }),
  listNotifications,
);

// Wajib sebelum /:id/read agar 'read-all' tidak terbaca sebagai :id
router.patch('/notifications/read-all', authenticate, markAllNotificationsRead);

router.patch(
  '/notifications/:id/read',
  authenticate,
  validate({ params: notificationIdParamsSchema }),
  markNotificationRead,
);

export default router;