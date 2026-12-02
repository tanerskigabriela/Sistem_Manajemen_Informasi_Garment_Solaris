import { ROLE } from '../constants';
import {
  passwordResetRepository,
  type LoginHistoryRecord,
  type PasswordResetRepository,
  type PasswordResetRequestRecord,
} from '../repositories/password-reset.repository';
import type {
  CreatePasswordResetRequestInput,
  ListPasswordResetRequestsQuery,
  LoginHistoryQuery,
} from '../schemas/password-reset.schema';
import type { AuthUser } from '../types/express';
import type { PaginationMeta } from '../utils/response';
import { sqlErrorNumber } from '../utils/sql-error';
import { BaseService } from './base.service';

export class PasswordResetService extends BaseService {
  constructor(
    private readonly repository: PasswordResetRepository = passwordResetRepository,
  ) {
    super('rsi');
  }

  /**
   * RB-61: Tidak pernah membocorkan apakah username terdaftar atau sudah memiliki permintaan MENUNGGU.
   * Respons controller selalu 202 dengan pesan yang sama.
   */
  async submitRequest(input: CreatePasswordResetRequestInput): Promise<void> {
    try {
      await this.runInTransaction(async (tx) => {
        const user = await this.repository.findActiveUserByUsername(
          tx,
          input.username,
        );
        if (!user || user.role_code === ROLE.SUPERADMIN) {
          return;
        }

        const alreadyPending = await this.repository.hasPendingRequest(
          tx,
          user.id,
        );
        if (alreadyPending) {
          return;
        }

        const requestId = await this.repository.createRequest(
          tx,
          user.id,
          input.note,
        );
        await this.repository.notifyAdminsNewResetRequest(
          tx,
          user.username,
          requestId,
        );
      });
    } catch (error) {
      // Bila terkena unique index uq_pwreset_one_pending akibat race condition, tetap return 202 (RB-61)
      const errNo = sqlErrorNumber(error);
      if (errNo === 2601 || errNo === 2627) {
        return;
      }
      throw error;
    }
  }

  async listRequests(
    query: ListPasswordResetRequestsQuery,
  ): Promise<{ items: PasswordResetRequestRecord[]; meta: PaginationMeta }> {
    const { items, total } = await this.repository.findPaginatedRequests({
      status: query.status,
      page: query.page,
      per_page: query.per_page,
    });

    const last_page = Math.max(1, Math.ceil(total / query.per_page));
    return {
      items,
      meta: {
        current_page: query.page,
        per_page: query.per_page,
        total,
        last_page,
      },
    };
  }

  async getMyLoginHistory(
    query: LoginHistoryQuery,
    actor: AuthUser,
  ): Promise<{ items: LoginHistoryRecord[]; meta: PaginationMeta }> {
    const { items, total } = await this.repository.findLoginHistory({
      user_id: actor.id,
      days: query.days,
      page: query.page,
      per_page: query.per_page,
    });

    const last_page = Math.max(1, Math.ceil(total / query.per_page));
    return {
      items,
      meta: {
        current_page: query.page,
        per_page: query.per_page,
        total,
        last_page,
      },
    };
  }
}

export const passwordResetService = new PasswordResetService();