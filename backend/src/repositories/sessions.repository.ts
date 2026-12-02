import sql from 'mssql';
import {
  SESSION_END_REASON,
  SESSION_STATUS,
  type RoleCode,
  type SessionStatus,
} from '../constants';
import { BaseRepository, type FindAllOptions } from './base.repository';

export interface ActiveSessionRecord {
  session_id: string;
  user_id: string;
  username: string;
  full_name: string;
  role_code: RoleCode;
  device: string | null;
  ip_address: string | null;
  login_at: Date;
  last_activity_at: Date;
}

export interface SessionLockRecord {
  id: string;
  user_id: string;
  username: string;
  role_code: RoleCode;
  status: SessionStatus;
}

export interface ListSessionsFilter {
  page: number;
  per_page: number;
  q?: string;
  role_code?: RoleCode;
}

export class SessionsRepository extends BaseRepository<ActiveSessionRecord> {
  constructor() {
    super('app.sessions', 'rsi');
  }

  async findById(id: string): Promise<ActiveSessionRecord | null> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query<ActiveSessionRecord>(`
        SELECT
          session_id,
          user_id,
          username,
          full_name,
          role_code,
          device,
          ip_address,
          login_at,
          last_activity_at
        FROM app.v_active_sessions
        WHERE session_id = @id
      `);

    return result.recordset[0] ?? null;
  }

  async findAll(options?: FindAllOptions): Promise<ActiveSessionRecord[]> {
    const { items } = await this.findPaginated({
      page: options?.page ?? 1,
      per_page: options?.per_page ?? 20,
      q: options?.search,
    });
    return items;
  }

  async findPaginated(
    filter: ListSessionsFilter,
  ): Promise<{ items: ActiveSessionRecord[]; total: number }> {
    const pool = await this.getPool();
    const conditions: string[] = [];

    const buildRequest = () => {
      const req = pool.request();
      if (filter.q) {
        req.input('q', sql.NVarChar(102), `%${filter.q}%`);
      }
      if (filter.role_code) {
        req.input('role_code', sql.VarChar(12), filter.role_code);
      }
      return req;
    };

    if (filter.q) {
      conditions.push(
        '(username LIKE @q OR full_name LIKE @q OR ip_address LIKE @q OR device LIKE @q)',
      );
    }
    if (filter.role_code) {
      conditions.push('role_code = @role_code');
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.per_page;

    const countResult = await buildRequest().query<{ total: number }>(`
      SELECT COUNT(*) AS total
      FROM app.v_active_sessions
      ${whereClause}
    `);

    const listResult = await buildRequest()
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, filter.per_page)
      .query<ActiveSessionRecord>(`
        SELECT
          session_id,
          user_id,
          username,
          full_name,
          role_code,
          device,
          ip_address,
          login_at,
          last_activity_at
        FROM app.v_active_sessions
        ${whereClause}
        ORDER BY last_activity_at DESC, login_at DESC
        OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY
      `);

    return {
      items: listResult.recordset,
      total: countResult.recordset[0]?.total ?? 0,
    };
  }

  async findByIdForUpdate(
    tx: sql.Transaction,
    id: string,
  ): Promise<SessionLockRecord | null> {
    const result = await new sql.Request(tx)
      .input('id', sql.UniqueIdentifier, id)
      .query<SessionLockRecord>(`
        SELECT
          s.id,
          s.user_id,
          u.username,
          u.role_code,
          s.status
        FROM app.sessions s WITH (UPDLOCK)
        JOIN app.users u ON u.id = s.user_id
        WHERE s.id = @id
      `);

    return result.recordset[0] ?? null;
  }

  async terminate(tx: sql.Transaction, sessionId: string): Promise<void> {
    await new sql.Request(tx)
      .input('id', sql.UniqueIdentifier, sessionId)
      .input('active_status', sql.VarChar(10), SESSION_STATUS.AKTIF)
      .input('ended_status', sql.VarChar(10), SESSION_STATUS.BERAKHIR)
      .input('end_reason', sql.VarChar(20), SESSION_END_REASON.DIAKHIRI_ADMIN)
      .query(`
        UPDATE app.sessions
        SET status = @ended_status,
            end_reason = @end_reason,
            ended_at = SYSDATETIME()
        WHERE id = @id AND status = @active_status
      `);
  }
}

export const sessionsRepository = new SessionsRepository();