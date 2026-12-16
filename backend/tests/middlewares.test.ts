import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ERROR_CODE, ROLE } from '../src/constants';
import { authorize } from '../src/middlewares/authorize';
import { errorHandler } from '../src/middlewares/error-handler';
import { validate } from '../src/middlewares/validate';
import { AppError } from '../src/utils/errors';
import { getRequestMeta } from '../src/utils/request-meta';

describe('authorize middleware', () => {
  it('calls next() without error when user has allowed role', async () => {
    const middleware = authorize(ROLE.ADMIN, ROLE.SUPERADMIN);
    const req = {
      user: {
        id: 'u1',
        username: 'admin',
        role_code: ROLE.ADMIN,
        employee_id: 'e1',
        factory_id: 'f1',
        session_id: 's1',
        must_change_password: false,
      },
    } as unknown as Request;

    let capturedError: unknown = 'NOT_CALLED';
    const next: NextFunction = (err?: unknown) => {
      capturedError = err;
    };

    await middleware(req, {} as Response, next);
    assert.equal(capturedError, undefined);
  });

  it('passes 401 ERR-AUTH-01 when req.user is missing', async () => {
    const middleware = authorize(ROLE.ADMIN);
    let capturedError: unknown;
    await middleware({} as Request, {} as Response, (err?: unknown) => {
      capturedError = err;
    });

    assert.ok(capturedError instanceof AppError);
    assert.equal(capturedError.httpStatus, 401);
    assert.equal(capturedError.errorCode, ERROR_CODE.AUTH_UNAUTHENTICATED);
  });
});

describe('validate middleware', () => {
  it('passes parsed body and calls next() on valid input', () => {
    const schema = z.object({ name: z.string().min(2) });
    const middleware = validate(schema);
    const req = { body: { name: 'Solaris' } } as unknown as Request;

    let capturedError: unknown = 'NOT_CALLED';
    middleware(req, {} as Response, (err?: unknown) => {
      capturedError = err;
    });

    assert.equal(capturedError, undefined);
    assert.deepEqual(req.body, { name: 'Solaris' });
  });

  it('passes 422 AppError with field details on invalid input', () => {
    const schema = z.object({ name: z.string().min(2) });
    const middleware = validate(schema);
    const req = { body: { name: '' } } as unknown as Request;

    let capturedError: unknown;
    middleware(req, {} as Response, (err?: unknown) => {
      capturedError = err;
    });

    assert.ok(capturedError instanceof AppError);
    assert.equal(capturedError.httpStatus, 422);
    assert.ok(Array.isArray(capturedError.errors) && capturedError.errors.length > 0);
  });
});

describe('getRequestMeta', () => {
  it('falls back to Unknown Device and 0.0.0.0 when headers/ip are absent', () => {
    const req = {
      get: () => undefined,
      ip: undefined,
      socket: {},
    } as unknown as Request;

    const meta = getRequestMeta(req);
    assert.equal(meta.device, 'Unknown Device');
    assert.equal(meta.ip_address, '0.0.0.0');
  });

  it('truncates long User-Agent to 150 chars and preserves req.ip', () => {
    const longUa = 'A'.repeat(200);
    const req = {
      get: () => longUa,
      ip: '203.0.113.10',
      socket: {},
    } as unknown as Request;

    const meta = getRequestMeta(req);
    assert.equal(meta.device.length, 150);
    assert.equal(meta.ip_address, '203.0.113.10');
  });
});

describe('errorHandler middleware', () => {
  it('formats AppError into standard JSON response', () => {
    let statusCode = 0;
    let payload: unknown;

    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        payload = body;
        return this;
      },
    } as unknown as Response;

    errorHandler(
      new AppError(403, ERROR_CODE.AUTH_FORBIDDEN, 'Ditolak'),
      {} as Request,
      res,
      (() => {}) as NextFunction,
    );

    assert.equal(statusCode, 403);
    assert.deepEqual(payload, {
      status: 'error',
      error_code: ERROR_CODE.AUTH_FORBIDDEN,
      message: 'Ditolak',
    });
  });
});
