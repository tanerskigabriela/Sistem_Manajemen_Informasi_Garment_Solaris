import sql from 'mssql';
import {
  NOTIF,
  PASSWORD_RESET_STATUS,
  ROLE,
  type PasswordResetStatus,
  type RoleCode,
} from '../constants';
import { BaseRepository, type FindAllOptions } from './base.repository';

export interface PasswordResetRequestRecord {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  role_code: RoleCode;
  note: string | null;
  status: PasswordResetStatus;
  requested_at: Date;
  handled_at: Date | null;
}

export interface LoginHistoryRecord {
  id: number;
  created_at: Date;
  action_type: string;
  device: string | null;
  ip_address: string | null;
}

export class PasswordResetRepository extends BaseRepository<PasswordResetRequestRecord> {
  constructor() {
    super('app.password_reset_requests', 'rsi');
  }

  async findById(id: string): Promise<PasswordResetRequestRecord | null> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query<PasswordResetRequestRecord>(`
        SELECT
          r.id,
          r.user_id,
          u.username,
          e.full_name,
          u.role_code,
          r.note,
          r.status,
          r.requested_at,
          r.handled_at
        FROM app.password_reset_requests r
        JOIN app.users u ON u.id = r.user_id
        JOIN garment.employees e ON e.id = u.employee_id
        WHERE r.id = @id
      `);

    return result.recordset[0] ?? null;
  }

  async findAll(
    options?: FindAllOptions,
  ): Promise<PasswordResetRequestRecord[]> {
    const { items } = await this.findPaginatedRequests({
      status: PASSWORD_RESET_STATUS.MENUNGGU,
      page: options?.page ?? 1,
      per_page: options?.per_page ?? 20,
    });
    return items;
  }

  async findActiveUserByUsername(
    tx: sql.Transaction,
    username: string,
  ): Promise<{ id: string; username: string; role_code: RoleCode } | null> {
    const result = await new sql.Request(tx)
      .input('username', sql.VarChar(50), username)
      .query<{ id: string; username: string; role_code: RoleCode }>(`
        SELECT id, username, role_code
        FROM app.users
        WHERE username = @username AND is_active = 1
      `);

    return result.recordset[0] ?? null;
  }

  async hasPendingRequest(
    tx: sql.Transaction,
    userId: string,
  ): Promise<boolean> {
    const result = await new sql.Request(tx)
      .input('user_id', sql.UniqueIdentifier, userId)
      .input('status', sql.VarChar(10), PASSWORD_RESET_STATUS.MENUNGGU)
      .query<{ id: string }>(`
        SELECT TOP (1) id
        FROM app.password_reset_requests WITH (UPDLOCK, HOLDLOCK)
        WHERE user_id = @user_id AND status = @status
      `);

    return result.recordset.length > 0;
  }

  async createRequest(
    tx: sql.Transaction,
    userId: string,
    note?: string,
  ): Promise<string> {
    const result = await new sql.Request(tx)
      .input('user_id', sql.UniqueIdentifier, userId)
      .input('note', sql.NVarChar(200), note && note.length > 0 ? note : null)
      .query<{ id: string }>(`
        INSERT INTO app.password_reset_requests (user_id, note)
        OUTPUT inserted.id
        VALUES (@user_id, @note)
      `);

    return result.recordset[0].id;
  }

  async notifyAdminsNewResetRequest(
    tx: sql.Transaction,
    username: string,
    requestId: string,
  ): Promise<void> {
    const admins = await new sql.Request(tx)
      .input('role_code', sql.VarChar(12), ROLE.ADMIN)
      .query<{ id: string }>(`
        SELECT id
        FROM app.users
        WHERE role_code = @role_code AND is_active = 1
      `);

    const message = `Permintaan reset password dari akun ${username}.`;
    const dedupKey = `pwreset:${requestId}`;

    for (const admin of admins.recordset) {
      await new sql.Request(tx)
        .input('recipient_id', sql.UniqueIdentifier, admin.id)
        .input('event_code', sql.Char(4), NOTIF.N10)
        .input('message', sql.NVarChar(300), message)
        .input('link', sql.VarChar(200), '/pengguna')
        .input('dedup_key', sql.VarChar(80), dedupKey)
        .execute('app.sp_create_notification');
    }
  }

  async findPaginatedRequests(filter: {
    status: PasswordResetStatus;
    page: number;
    per_page: number;
  }): Promise<{ items: PasswordResetRequestRecord[]; total: number }> {
    const pool = await this.getPool();
    const offset = (filter.page - 1) * filter.per_page;

    const countResult = await pool
      .request()
      .input('status', sql.VarChar(10), filter.status)
      .query<{ total: number }>(`
        SELECT COUNT(*) AS total
        FROM app.password_reset_requests
        WHERE status = @status
      `);

    const listResult = await pool
      .request()
      .input('status', sql.VarChar(10), filter.status)
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, filter.per_page)
      .query<PasswordResetRequestRecord>(`
        SELECT
          r.id,
          r.user_id,
          u.username,
          e.full_name,
          u.role_code,
          r.note,
          r.status,
          r.requested_at,
          r.handled_at
        FROM app.password_reset_requests r
        JOIN app.users u ON u.id = r.user_id
        JOIN garment.employees e ON e.id = u.employee_id
        WHERE r.status = @status
        ORDER BY r.requested_at DESC
        OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY
      `);

    return {
      items: listResult.recordset,
      total: countResult.recordset[0]?.total ?? 0,
    };
  }

  async findLoginHistory(filter: {
    user_id: string;
    days: number;
    page: number;
    per_page: number;
  }): Promise<{ items: LoginHistoryRecord[]; total: number }> {
    const pool = await this.getPool();
    const offset = (filter.page - 1) * filter.per_page;

    const countResult = await pool
      .request()
      .input('user_id', sql.UniqueIdentifier, filter.user_id)
      .input('days', sql.Int, filter.days)
      .query<{ total: number }>(`
        SELECT COUNT(*) AS total
        FROM app.v_login_history
        WHERE user_id = @user_id
          AND created_at >= DATEADD(DAY, -@days, SYSDATETIME())
      `);

    const listResult = await pool
      .request()
      .input('user_id', sql.UniqueIdentifier, filter.user_id)
      .input('days', sql.Int, filter.days)
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, filter.per_page)
      .query<LoginHistoryRecord>(`
        SELECT
          id,
          created_at,
          action_type,
          device,
          ip_address
        FROM app.v_login_history
        WHERE user_id = @user_id
          AND created_at >= DATEADD(DAY, -@days, SYSDATETIME())
        ORDER BY created_at DESC, id DESC
        OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY
      `);

    return {
      items: listResult.recordset,
      total: countResult.recordset[0]?.total ?? 0,
    };
  }
}

export const passwordResetRepository = new PasswordResetRepository();