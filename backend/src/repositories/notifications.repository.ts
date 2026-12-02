import sql from 'mssql';
import { BaseRepository, type FindAllOptions } from './base.repository';

export interface NotificationRecord {
  id: string;
  event_code: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: Date;
}

export interface NotificationOwnerRecord {
  id: string;
  recipient_id: string;
  is_read: boolean;
}

export interface ListNotificationsFilter {
  recipient_id: string;
  page: number;
  per_page: number;
  unread?: boolean;
  since?: Date;
}

export class NotificationsRepository extends BaseRepository<NotificationRecord> {
  constructor() {
    super('app.notifications', 'rsi');
  }

  async findById(id: string): Promise<NotificationRecord | null> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query<NotificationRecord>(`
        SELECT
          id,
          RTRIM(event_code) AS event_code,
          message,
          link,
          is_read,
          created_at
        FROM app.notifications
        WHERE id = @id
      `);

    return result.recordset[0] ?? null;
  }

  async findAll(_options?: FindAllOptions): Promise<NotificationRecord[]> {
    const pool = await this.getPool();
    const result = await pool.request().query<NotificationRecord>(`
      SELECT TOP (50)
        id,
        RTRIM(event_code) AS event_code,
        message,
        link,
        is_read,
        created_at
      FROM app.notifications
      ORDER BY created_at DESC
    `);

    return result.recordset;
  }

  async findPaginatedForRecipient(
    filter: ListNotificationsFilter,
  ): Promise<{
    items: NotificationRecord[];
    total: number;
    unread_count: number;
  }> {
    const pool = await this.getPool();
    const conditions: string[] = ['recipient_id = @recipient_id'];

    const buildRequest = () => {
      const req = pool
        .request()
        .input('recipient_id', sql.UniqueIdentifier, filter.recipient_id);
      if (filter.unread !== undefined) {
        req.input('is_read', sql.Bit, filter.unread ? 0 : 1);
      }
      if (filter.since) {
        req.input('since', sql.DateTime2(0), filter.since);
      }
      return req;
    };

    if (filter.unread !== undefined) {
      conditions.push('is_read = @is_read');
    }
    if (filter.since) {
      conditions.push('created_at > @since');
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const offset = (filter.page - 1) * filter.per_page;

    const countResult = await buildRequest().query<{ total: number }>(`
      SELECT COUNT(*) AS total
      FROM app.notifications
      ${whereClause}
    `);

    const unreadResult = await pool
      .request()
      .input('recipient_id', sql.UniqueIdentifier, filter.recipient_id)
      .query<{ unread_count: number }>(`
        SELECT COUNT(*) AS unread_count
        FROM app.notifications
        WHERE recipient_id = @recipient_id AND is_read = 0
      `);

    const listResult = await buildRequest()
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, filter.per_page)
      .query<NotificationRecord>(`
        SELECT
          id,
          RTRIM(event_code) AS event_code,
          message,
          link,
          is_read,
          created_at
        FROM app.notifications
        ${whereClause}
        ORDER BY created_at DESC
        OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY
      `);

    return {
      items: listResult.recordset,
      total: countResult.recordset[0]?.total ?? 0,
      unread_count: unreadResult.recordset[0]?.unread_count ?? 0,
    };
  }

  async findByIdForUpdate(
    tx: sql.Transaction,
    id: string,
  ): Promise<NotificationOwnerRecord | null> {
    const result = await new sql.Request(tx)
      .input('id', sql.UniqueIdentifier, id)
      .query<NotificationOwnerRecord>(`
        SELECT id, recipient_id, is_read
        FROM app.notifications WITH (UPDLOCK)
        WHERE id = @id
      `);

    return result.recordset[0] ?? null;
  }

  async markAsRead(
    tx: sql.Transaction,
    id: string,
    recipientId: string,
  ): Promise<void> {
    await new sql.Request(tx)
      .input('id', sql.UniqueIdentifier, id)
      .input('recipient_id', sql.UniqueIdentifier, recipientId)
      .query(`
        UPDATE app.notifications
        SET is_read = 1
        WHERE id = @id AND recipient_id = @recipient_id AND is_read = 0
      `);
  }

  async markAllAsRead(
    tx: sql.Transaction,
    recipientId: string,
  ): Promise<number> {
    const result = await new sql.Request(tx)
      .input('recipient_id', sql.UniqueIdentifier, recipientId)
      .query(`
        UPDATE app.notifications
        SET is_read = 1
        WHERE recipient_id = @recipient_id AND is_read = 0
      `);

    return result.rowsAffected[0] ?? 0;
  }
}

export const notificationsRepository = new NotificationsRepository();