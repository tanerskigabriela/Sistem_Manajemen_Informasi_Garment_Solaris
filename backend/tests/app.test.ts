import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import app, { isSwaggerEnabled } from '../src/app';
import { ERROR_CODE } from '../src/constants';
import { swaggerDocument } from '../src/docs/swagger';

let server: http.Server;
let baseUrl: string;

before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('Express app & security endpoints', () => {
  it('returns 404 JSON envelope for unknown route', async () => {
    const res = await fetch(`${baseUrl}/api/v1/route-yang-tidak-ada`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as {
      status: string;
      error_code: string;
      message: string;
    };
    assert.equal(body.status, 'error');
    assert.equal(body.error_code, ERROR_CODE.SYS_INTERNAL);
  });

  it('rejects unauthenticated access to /api/v1/auth/me with 401 ERR-AUTH-01', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(res.status, 401);
    const body = (await res.json()) as { status: string; error_code: string };
    assert.equal(body.status, 'error');
    assert.equal(body.error_code, ERROR_CODE.AUTH_UNAUTHENTICATED);
  });

  it('rejects unauthenticated access to SMBD endpoints with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/smbd/tables`);
    assert.equal(res.status, 401);
    const body = (await res.json()) as { status: string; error_code: string };
    assert.equal(body.status, 'error');
    assert.equal(body.error_code, ERROR_CODE.AUTH_UNAUTHENTICATED);
  });

  it('validates login payload and returns 422 on empty body', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 422);
    const body = (await res.json()) as { status: string; error_code: string };
    assert.equal(body.status, 'error');
  });

  it('enforces rate limiting on password reset endpoint (429 ERR-SYS-03)', async () => {
    let lastStatus = 0;
    let lastBody: { status?: string; error_code?: string } = {};

    // Limit is 10 requests per 15 minutes; send 11 invalid payloads (422) so no DB call is made
    for (let i = 0; i < 11; i++) {
      const res = await fetch(`${baseUrl}/api/v1/auth/password-reset-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      lastStatus = res.status;
      lastBody = (await res.json()) as { status?: string; error_code?: string };
    }

    assert.equal(lastStatus, 429);
    assert.equal(lastBody.status, 'error');
    assert.equal(lastBody.error_code, ERROR_CODE.SYS_RATE_LIMITED);
  });

  it('exposes Swagger UI in non-production and includes SMBD paths', async () => {
    assert.equal(isSwaggerEnabled, true);
    const paths = swaggerDocument.paths as Record<string, unknown>;
    assert.ok(paths['/smbd/tables']);
    assert.ok(paths['/smbd/employees']);
    assert.ok(paths['/smbd/invoices']);
    assert.ok(paths['/smbd/purchase-orders']);
    assert.ok(paths['/smbd/equipment']);

    const res = await fetch(`${baseUrl}/docs/`, { redirect: 'manual' });
    assert.equal(res.status, 200);
  });
});
