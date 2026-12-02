import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODE, ERROR_MESSAGE } from '../constants';
import type {
  ListNotificationsQuery,
  NotificationIdParams,
} from '../schemas/notifications.schema';
import { notificationsService } from '../services/notifications.service';
import { AppError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export async function listNotifications(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(
        401,
        ERROR_CODE.AUTH_UNAUTHENTICATED,
        ERROR_MESSAGE[ERROR_CODE.AUTH_UNAUTHENTICATED],
      );
    }

    const query = req.query as unknown as ListNotificationsQuery;
    const { items, meta } = await notificationsService.listForUser(
      query,
      req.user,
    );

    sendSuccess(res, items, undefined, meta);
  } catch (error) {
    next(error);
  }
}

export async function markNotificationRead(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(
        401,
        ERROR_CODE.AUTH_UNAUTHENTICATED,
        ERROR_MESSAGE[ERROR_CODE.AUTH_UNAUTHENTICATED],
      );
    }

    const { id } = req.params as unknown as NotificationIdParams;
    const result = await notificationsService.markRead(id, req.user);
    sendSuccess(res, result, 'Notifikasi ditandai sudah dibaca.');
  } catch (error) {
    next(error);
  }
}

export async function markAllNotificationsRead(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(
        401,
        ERROR_CODE.AUTH_UNAUTHENTICATED,
        ERROR_MESSAGE[ERROR_CODE.AUTH_UNAUTHENTICATED],
      );
    }

    const result = await notificationsService.markAllRead(req.user);
    sendSuccess(res, result, 'Semua notifikasi ditandai sudah dibaca.');
  } catch (error) {
    next(error);
  }
}