import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODE, ERROR_MESSAGE } from '../constants';
import type {
  ListSessionsQuery,
  SessionIdParams,
} from '../schemas/sessions.schema';
import { sessionsService } from '../services/sessions.service';
import { AppError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess } from '../utils/response';

export async function listSessions(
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

    const query = req.query as unknown as ListSessionsQuery;
    const { items, meta } = await sessionsService.listSessions(query, req.user);
    sendSuccess(res, items, undefined, meta);
  } catch (error) {
    next(error);
  }
}

export async function terminateSession(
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

    const { id } = req.params as unknown as SessionIdParams;
    const meta = getRequestMeta(req);
    await sessionsService.terminateSession(id, req.user, meta);
    sendSuccess(res, null, 'Sesi pengguna berhasil diakhiri.');
  } catch (error) {
    next(error);
  }
}