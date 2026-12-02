import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODE, ERROR_MESSAGE } from '../constants';
import type {
  CreatePasswordResetRequestInput,
  ListPasswordResetRequestsQuery,
  LoginHistoryQuery,
} from '../schemas/password-reset.schema';
import { passwordResetService } from '../services/password-reset.service';
import { AppError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export async function createPasswordResetRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as CreatePasswordResetRequestInput;
    await passwordResetService.submitRequest(body);

    sendSuccess(
      res,
      null,
      'Permintaan telah dikirim ke Administrator Sistem. Hubungi Administrator untuk menerima password sementara.',
      undefined,
      202,
    );
  } catch (error) {
    next(error);
  }
}

export async function listPasswordResetRequests(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = req.query as unknown as ListPasswordResetRequestsQuery;
    const { items, meta } = await passwordResetService.listRequests(query);
    sendSuccess(res, items, undefined, meta);
  } catch (error) {
    next(error);
  }
}

export async function getMyLoginHistory(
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

    const query = req.query as unknown as LoginHistoryQuery;
    const { items, meta } = await passwordResetService.getMyLoginHistory(
      query,
      req.user,
    );
    sendSuccess(res, items, undefined, meta);
  } catch (error) {
    next(error);
  }
}