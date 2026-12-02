import {
  ACTION_TYPE,
  ERROR_CODE,
  ERROR_MESSAGE,
  ROLE,
  SESSION_END_REASON,
  SESSION_STATUS,
} from '../constants';
import {
  sessionsRepository,
  type ActiveSessionRecord,
  type SessionsRepository,
} from '../repositories/sessions.repository';
import type { ListSessionsQuery } from '../schemas/sessions.schema';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/errors';
import type { RequestMeta } from '../utils/request-meta';
import type { PaginationMeta } from '../utils/response';
import { BaseService } from './base.service';

export interface ActiveSessionItem extends ActiveSessionRecord {
  is_current: boolean;
}

export class SessionsService extends BaseService {
  constructor(
    private readonly repository: SessionsRepository = sessionsRepository,
  ) {
    super('rsi');
  }

  async listSessions(
    query: ListSessionsQuery,
    actor: AuthUser,
  ): Promise<{ items: ActiveSessionItem[]; meta: PaginationMeta }> {
    const { items, total } = await this.repository.findPaginated({
      page: query.page,
      per_page: query.per_page,
      q: query.q,
      role_code: query.role_code,
    });

    const mapped: ActiveSessionItem[] = items.map((item) => ({
      ...item,
      is_current:
        item.session_id.toLowerCase() === actor.session_id.toLowerCase(),
    }));

    const last_page = Math.max(1, Math.ceil(total / query.per_page));
    return {
      items: mapped,
      meta: {
        current_page: query.page,
        per_page: query.per_page,
        total,
        last_page,
      },
    };
  }

  async terminateSession(
    sessionId: string,
    actor: AuthUser,
    meta: RequestMeta,
  ): Promise<void> {
    await this.runInTransaction(async (tx) => {
      const existing = await this.repository.findByIdForUpdate(tx, sessionId);
      if (!existing || existing.status !== SESSION_STATUS.AKTIF) {
        throw new AppError(
          404,
          ERROR_CODE.SESSION_NOT_FOUND,
          ERROR_MESSAGE[ERROR_CODE.SESSION_NOT_FOUND],
        );
      }

      if (existing.role_code === ROLE.SUPERADMIN) {
        throw new AppError(
          403,
          ERROR_CODE.AUTH_FORBIDDEN,
          ERROR_MESSAGE[ERROR_CODE.AUTH_FORBIDDEN],
        );
      }

      if (existing.id.toLowerCase() === actor.session_id.toLowerCase()) {
        throw new AppError(
          409,
          ERROR_CODE.AUTH_FORBIDDEN,
          'Anda tidak dapat mengakhiri sesi sendiri dari sini. Gunakan tombol Keluar.',
        );
      }

      await this.repository.terminate(tx, sessionId);

      await this.recordActivity(tx, {
        user_id: actor.id,
        username: actor.username,
        action_type: ACTION_TYPE.SESI_DIAKHIRI,
        resource_type: 'app.sessions',
        resource_id: sessionId,
        old_values: {
          status: SESSION_STATUS.AKTIF,
          target_username: existing.username,
        },
        new_values: {
          status: SESSION_STATUS.BERAKHIR,
          end_reason: SESSION_END_REASON.DIAKHIRI_ADMIN,
        },
        device: meta.device,
        ip_address: meta.ip_address,
      });
    });
  }
}

export const sessionsService = new SessionsService();