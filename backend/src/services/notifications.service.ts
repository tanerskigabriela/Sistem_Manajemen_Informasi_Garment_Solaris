import { ERROR_CODE, ERROR_MESSAGE } from '../constants';
import {
  notificationsRepository,
  type NotificationRecord,
  type NotificationsRepository,
} from '../repositories/notifications.repository';
import type { ListNotificationsQuery } from '../schemas/notifications.schema';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/errors';
import type { PaginationMeta } from '../utils/response';
import { BaseService } from './base.service';

export interface NotificationListMeta extends PaginationMeta {
  unread_count: number;
}

export class NotificationsService extends BaseService {
  constructor(
    private readonly repository: NotificationsRepository = notificationsRepository,
  ) {
    super('rsi');
  }

  async listForUser(
    query: ListNotificationsQuery,
    actor: AuthUser,
  ): Promise<{
    items: NotificationRecord[];
    meta: NotificationListMeta;
  }> {
    const { items, total, unread_count } =
      await this.repository.findPaginatedForRecipient({
        recipient_id: actor.id,
        page: query.page,
        per_page: query.per_page,
        unread: query.unread,
        since: query.since ? new Date(query.since) : undefined,
      });

    const last_page = Math.max(1, Math.ceil(total / query.per_page));
    return {
      items,
      meta: {
        unread_count,
        current_page: query.page,
        per_page: query.per_page,
        total,
        last_page,
      },
    };
  }

  async markRead(
    notificationId: string,
    actor: AuthUser,
  ): Promise<{ id: string; is_read: true }> {
    await this.runInTransaction(async (tx) => {
      const existing = await this.repository.findByIdForUpdate(
        tx,
        notificationId,
      );
      if (!existing) {
        throw new AppError(
          404,
          ERROR_CODE.SYS_INTERNAL,
          'Notifikasi tidak ditemukan.',
        );
      }

      if (existing.recipient_id.toLowerCase() !== actor.id.toLowerCase()) {
        throw new AppError(
          403,
          ERROR_CODE.AUTH_FORBIDDEN,
          ERROR_MESSAGE[ERROR_CODE.AUTH_FORBIDDEN],
        );
      }

      if (!existing.is_read) {
        await this.repository.markAsRead(tx, notificationId, actor.id);
      }
    });

    return { id: notificationId, is_read: true };
  }

  async markAllRead(actor: AuthUser): Promise<{ updated: number }> {
    const updated = await this.runInTransaction((tx) =>
      this.repository.markAllAsRead(tx, actor.id),
    );
    return { updated };
  }
}

export const notificationsService = new NotificationsService();