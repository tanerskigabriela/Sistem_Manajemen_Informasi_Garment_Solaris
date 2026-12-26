import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import sql from 'mssql';
import { z, type ZodTypeAny } from 'zod';
import { ACTION_TYPE } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import type { FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { getSmbdActor } from './context';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

export type ColType = 'uuid' | 'string' | 'int' | 'decimal' | 'bit' | 'date' | 'time';

export interface CrudColumn {
  name: string;
  label: string;
  type: ColType;
  required?: boolean;
  max?: number;
  min?: number;
  enum?: string[];
  options?: string;
  readOnlyOnEdit?: boolean;
  computed?: boolean;
  hideInList?: boolean;
  auto?: 'factory' | 'employee';
}

export interface CrudConfig {
  path: string;
  table: string;
  resourceType: string;
  pk: string[];
  columns: CrudColumn[];
  listSql?: string;
  searchColumns: string[];
  filters?: string[];
  orderBy: string;
  allowCreate: boolean;
  allowUpdate: boolean;
  allowDelete: boolean;
  softDelete?: 'is_active';
}

function bindSqlParam(
  req: sql.Request,
  name: string,
  type: ColType,
  value: unknown,
): void {
  const val = value === undefined || value === '' ? null : value;
  switch (type) {
    case 'uuid':
      req.input(name, sql.UniqueIdentifier, val);
      break;
    case 'int':
      req.input(name, sql.Int, val === null ? null : Number(val));
      break;
    case 'decimal':
      req.input(name, sql.Decimal(18, 4), val === null ? null : Number(val));
      break;
    case 'bit':
      req.input(name, sql.Bit, val === null ? null : Boolean(val));
      break;
    case 'date':
      req.input(name, sql.Date, val);
      break;
    case 'time':
      req.input(name, sql.VarChar(8), val);
      break;
    default:
      req.input(name, sql.NVarChar(sql.MAX), val === null ? null : String(val));
      break;
  }
}

function buildColumnZod(col: CrudColumn, isUpdate: boolean): ZodTypeAny {
  let schema: ZodTypeAny;

  if (col.enum && col.enum.length > 0) {
    schema = z.enum(col.enum as [string, ...string[]], {
      errorMap: () => ({ message: `${col.label} harus salah satu dari: ${col.enum?.join(', ')}.` }),
    });
  } else {
    switch (col.type) {
      case 'uuid':
        schema = z.string().uuid(`${col.label} harus berupa UUID yang valid.`);
        break;
      case 'int': {
        let s = z.coerce.number({ invalid_type_error: `${col.label} harus berupa angka bulat.` }).int(`${col.label} harus berupa angka bulat.`);
        if (col.min !== undefined) s = s.min(col.min, `${col.label} minimal ${col.min}.`);
        if (col.max !== undefined) s = s.max(col.max, `${col.label} maksimal ${col.max}.`);
        schema = s;
        break;
      }
      case 'decimal': {
        let s = z.coerce.number({ invalid_type_error: `${col.label} harus berupa angka.` });
        if (col.min !== undefined) s = s.min(col.min, `${col.label} minimal ${col.min}.`);
        if (col.max !== undefined) s = s.max(col.max, `${col.label} maksimal ${col.max}.`);
        schema = s;
        break;
      }
      case 'bit':
        schema = z.boolean({ invalid_type_error: `${col.label} harus bernilai benar/salah.` });
        break;
      case 'date':
        schema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${col.label} harus berformat YYYY-MM-DD.`);
        break;
      case 'time':
        schema = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, `${col.label} harus berformat HH:MM atau HH:MM:SS.`);
        break;
      default: {
        let s = z.string();
        if (col.required && !isUpdate) {
          s = s.trim().min(1, `${col.label} wajib diisi.`);
        }
        if (col.max !== undefined) {
          s = s.max(col.max, `${col.label} maksimal ${col.max} karakter.`);
        }
        schema = s;
        break;
      }
    }
  }

  if (isUpdate) {
    return schema.nullable().optional();
  }
  if (!col.required) {
    return z.preprocess(
      (v) => (v === '' ? null : v),
      schema.nullable().optional(),
    );
  }
  return schema;
}

function buildZodSchema(cfg: CrudConfig, isUpdate: boolean) {
  const shape: Record<string, ZodTypeAny> = {};
  for (const col of cfg.columns) {
    if (col.auto || col.computed) continue;
    if (isUpdate && (col.readOnlyOnEdit || cfg.pk.includes(col.name))) continue;
    shape[col.name] = buildColumnZod(col, isUpdate);
  }
  return z.object(shape);
}

function parseKeyParam(rawKey: string, cfg: CrudConfig): string[] {
  const decoded = decodeURIComponent(rawKey);
  const parts = cfg.pk.length === 1 ? [decoded] : decoded.split('~');
  if (parts.length !== cfg.pk.length || parts.some((p) => !p)) {
    throw smbdError(SMBD_ERROR.NOT_FOUND);
  }
  return parts;
}

function buildPkWhere(
  request: sql.Request,
  cfg: CrudConfig,
  pkValues: string[],
  colMap: Map<string, CrudColumn>,
): string {
  return cfg.pk
    .map((pkCol, idx) => {
      const colType = colMap.get(pkCol)?.type ?? (pkCol === 'id' ? 'uuid' : 'string');
      bindSqlParam(request, `pk_${idx}`, colType, pkValues[idx]);
      return `[${pkCol}] = @pk_${idx}`;
    })
    .join(' AND ');
}

function buildKeyObject(cfg: CrudConfig, row: Record<string, unknown>): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const pkCol of cfg.pk) {
    obj[pkCol] = row[pkCol];
  }
  return obj;
}

function toLogResourceId(pkValues: string[]): string {
  return String(pkValues[0] ?? '').slice(0, 36);
}

export function createCrudRouter(cfg: CrudConfig): Router {
  if (cfg.resourceType.length > 40) {
    throw new Error(
      `CrudConfig "${cfg.path}": resourceType "${cfg.resourceType}" melebihi 40 karakter.`,
    );
  }

  const router = Router();
  const basePath = cfg.path.startsWith('/') ? cfg.path : `/${cfg.path}`;
  const colMap = new Map(cfg.columns.map((c) => [c.name, c]));
  const createSchema = buildZodSchema(cfg, false);
  const updateSchema = buildZodSchema(cfg, true);

  const forwardError = (err: unknown, next: NextFunction): void => {
    const mapped = mapSmbdSqlError(err);
    next(mapped ?? err);
  };

  // GET /smbd/{path}
  router.get(basePath, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
      const offset = (page - 1) * perPage;
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const pool = await getPool('smbd');
      const countReq = pool.request();
      const dataReq = pool.request();
      const whereParts: string[] = [];

      if (q && cfg.searchColumns.length > 0) {
        countReq.input('q', sql.NVarChar(200), `%${q}%`);
        dataReq.input('q', sql.NVarChar(200), `%${q}%`);
        const likes = cfg.searchColumns.map(
          (col) => `CAST([${col}] AS NVARCHAR(MAX)) LIKE @q`,
        );
        whereParts.push(`(${likes.join(' OR ')})`);
      }

      for (const filterCol of cfg.filters ?? []) {
        const rawVal = req.query[filterCol];
        if (typeof rawVal === 'string' && rawVal.trim() !== '') {
          const colType = colMap.get(filterCol)?.type ?? 'string';
          bindSqlParam(countReq, `f_${filterCol}`, colType, rawVal.trim());
          bindSqlParam(dataReq, `f_${filterCol}`, colType, rawVal.trim());
          whereParts.push(`[${filterCol}] = @f_${filterCol}`);
        }
      }

      const sourceSql = cfg.listSql
        ? `(${cfg.listSql}) AS _t`
        : `${cfg.table} AS _t`;
      const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

      const countRes = await countReq.query<{ total: number }>(
        `SELECT COUNT(*) AS total FROM ${sourceSql} ${whereSql};`,
      );
      const total = countRes.recordset[0]?.total ?? 0;

      dataReq.input('offset', sql.Int, offset);
      dataReq.input('per_page', sql.Int, perPage);
      const dataRes = await dataReq.query(`
        SELECT * FROM ${sourceSql}
        ${whereSql}
        ORDER BY ${cfg.orderBy}
        OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY;
      `);

      const meta: PaginationMeta = {
        current_page: page,
        per_page: perPage,
        total,
        last_page: Math.max(1, Math.ceil(total / perPage)),
      };
      sendSuccess(res, dataRes.recordset, undefined, meta);
    } catch (err) {
      forwardError(err, next);
    }
  });

  // GET /smbd/{path}/:key
  router.get(`${basePath}/:key`, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pkValues = parseKeyParam(req.params.key, cfg);
      const pool = await getPool('smbd');
      const request = pool.request();
      const whereSql = buildPkWhere(request, cfg, pkValues, colMap);

      const result = await request.query(`SELECT * FROM ${cfg.table} WHERE ${whereSql};`);
      const row = result.recordset[0];
      if (!row) {
        throw smbdError(SMBD_ERROR.NOT_FOUND);
      }
      sendSuccess(res, row);
    } catch (err) {
      forwardError(err, next);
    }
  });

  // POST /smbd/{path}
  if (cfg.allowCreate) {
    router.post(basePath, async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = createSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          const errors: FieldError[] = parsed.error.issues.map((i) => ({
            field: i.path.join('.') || 'body',
            message: i.message,
          }));
          throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
        }

        const { device, ip_address } = getRequestMeta(req);
        const inserted = await withTransaction(async (tx) => {
          const actor = await getSmbdActor(tx, res);
          const payload: Record<string, unknown> = { ...parsed.data };

          for (const col of cfg.columns) {
            if (col.auto === 'factory') payload[col.name] = actor.factory_id;
            if (col.auto === 'employee') payload[col.name] = actor.employee_id;
          }

          const insertCols = Object.keys(payload).filter((k) => payload[k] !== undefined);
          const request = new sql.Request(tx);
          insertCols.forEach((colName, idx) => {
            const colType = colMap.get(colName)?.type ?? 'string';
            bindSqlParam(request, `v_${idx}`, colType, payload[colName]);
          });

          const colsSql = insertCols.map((c) => `[${c}]`).join(', ');
          const valsSql = insertCols.map((_, idx) => `@v_${idx}`).join(', ');
          const hasAllPkInPayload = cfg.pk.every(
            (pkCol) => payload[pkCol] !== undefined && payload[pkCol] !== null && payload[pkCol] !== '',
          );

          let row: Record<string, unknown>;
          if (hasAllPkInPayload) {
            await request.query(`
              INSERT INTO ${cfg.table} (${colsSql})
              VALUES (${valsSql});
            `);
            const pkValsForSelect = cfg.pk.map((pkCol) => String(payload[pkCol]));
            const selReq = new sql.Request(tx);
            const selWhere = buildPkWhere(selReq, cfg, pkValsForSelect, colMap);
            const selRes = await selReq.query(
              `SELECT * FROM ${cfg.table} WHERE ${selWhere};`,
            );
            row = selRes.recordset[0] as Record<string, unknown>;
          } else {
            const pkCol = cfg.pk[0];
            const resInsert = await request.query(`
              DECLARE @new_pk TABLE (pk_val UNIQUEIDENTIFIER);
              INSERT INTO ${cfg.table} (${colsSql})
              OUTPUT INSERTED.[${pkCol}] INTO @new_pk (pk_val)
              VALUES (${valsSql});
              SELECT t.*
              FROM ${cfg.table} t
              JOIN @new_pk n ON t.[${pkCol}] = n.pk_val;
            `);
            row = resInsert.recordset[0] as Record<string, unknown>;
          }
          const pkValues = cfg.pk.map((k) => String(row[k] ?? ''));

          await logActivity(tx, {
            user_id: actor.user_id,
            username: actor.username,
            action_type: ACTION_TYPE.TAMBAH,
            resource_type: cfg.resourceType,
            resource_id: toLogResourceId(pkValues),
            new_values: { _key: buildKeyObject(cfg, row), ...row },
            device,
            ip_address,
          });

          return row;
        }, 'smbd');

        sendSuccess(res, inserted, 'Data berhasil ditambahkan.', undefined, 201);
      } catch (err) {
        forwardError(err, next);
      }
    });
  }

  // PATCH /smbd/{path}/:key/active (didaftarkan sebelum PATCH /:key)
  if (cfg.softDelete === 'is_active') {
    const activeSchema = z.object({ is_active: z.boolean() });
    router.patch(
      `${basePath}/:key/active`,
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const pkValues = parseKeyParam(req.params.key, cfg);
          const parsed = activeSchema.safeParse(req.body ?? {});
          if (!parsed.success) {
            throw smbdError(SMBD_ERROR.VALIDATION, undefined, [
              { field: 'is_active', message: 'Status aktif wajib bernilai boolean.' },
            ]);
          }

          const { device, ip_address } = getRequestMeta(req);
          const updated = await withTransaction(async (tx) => {
            const actor = await getSmbdActor(tx, res);
            const findReq = new sql.Request(tx);
            const whereSql = buildPkWhere(findReq, cfg, pkValues, colMap);
            const existingRes = await findReq.query(
              `SELECT * FROM ${cfg.table} WHERE ${whereSql};`,
            );
            const existing = existingRes.recordset[0] as Record<string, unknown> | undefined;
            if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND);

            const updReq = new sql.Request(tx);
            const updWhere = buildPkWhere(updReq, cfg, pkValues, colMap);
            updReq.input('is_active', sql.Bit, parsed.data.is_active);
            const updRes = await updReq.query(`
              UPDATE ${cfg.table}
              SET [is_active] = @is_active
              WHERE ${updWhere};
              SELECT * FROM ${cfg.table} WHERE ${updWhere};
            `);
            const row = updRes.recordset[0] as Record<string, unknown>;

            await logActivity(tx, {
              user_id: actor.user_id,
              username: actor.username,
              action_type: ACTION_TYPE.UBAH,
              resource_type: cfg.resourceType,
              resource_id: toLogResourceId(pkValues),
              old_values: { _key: buildKeyObject(cfg, existing), is_active: existing.is_active },
              new_values: { _key: buildKeyObject(cfg, row), is_active: row.is_active },
              device,
              ip_address,
            });

            return row;
          }, 'smbd');

          sendSuccess(res, updated, 'Status data berhasil diperbarui.');
        } catch (err) {
          forwardError(err, next);
        }
      },
    );
  }

  // PATCH /smbd/{path}/:key
  if (cfg.allowUpdate) {
    router.patch(`${basePath}/:key`, async (req: Request, res: Response, next: NextFunction) => {
      try {
        const pkValues = parseKeyParam(req.params.key, cfg);
        const body = (req.body ?? {}) as Record<string, unknown>;

        // Tolak pengubahan kolom pk atau readOnlyOnEdit (422 ERR-SMBD-02)
        const forbiddenFields: FieldError[] = [];
        for (const key of Object.keys(body)) {
          const col = colMap.get(key);
          if (cfg.pk.includes(key) || col?.readOnlyOnEdit || col?.computed) {
            forbiddenFields.push({
              field: key,
              message: `Kolom ${col?.label ?? key} tidak dapat diubah.`,
            });
          }
        }
        if (forbiddenFields.length > 0) {
          throw smbdError(SMBD_ERROR.VALIDATION, undefined, forbiddenFields);
        }

        const parsed = updateSchema.safeParse(body);
        if (!parsed.success) {
          const errors: FieldError[] = parsed.error.issues.map((i) => ({
            field: i.path.join('.') || 'body',
            message: i.message,
          }));
          throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
        }

        const updateCols = Object.keys(parsed.data).filter(
          (k) => parsed.data[k] !== undefined,
        );
        if (updateCols.length === 0) {
          throw smbdError(SMBD_ERROR.VALIDATION, 'Tidak ada kolom yang diubah.');
        }

        const { device, ip_address } = getRequestMeta(req);
        const updated = await withTransaction(async (tx) => {
          const actor = await getSmbdActor(tx, res);
          const findReq = new sql.Request(tx);
          const findWhere = buildPkWhere(findReq, cfg, pkValues, colMap);
          const existingRes = await findReq.query(
            `SELECT * FROM ${cfg.table} WHERE ${findWhere};`,
          );
          const existing = existingRes.recordset[0] as Record<string, unknown> | undefined;
          if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND);

          const updReq = new sql.Request(tx);
          const updWhere = buildPkWhere(updReq, cfg, pkValues, colMap);
          const setSql = updateCols
            .map((colName, idx) => {
              const colType = colMap.get(colName)?.type ?? 'string';
              bindSqlParam(updReq, `u_${idx}`, colType, parsed.data[colName]);
              return `[${colName}] = @u_${idx}`;
            })
            .join(', ');

          const updRes = await updReq.query(`
            UPDATE ${cfg.table}
            SET ${setSql}
            WHERE ${updWhere};
            SELECT * FROM ${cfg.table} WHERE ${updWhere};
          `);
          const row = updRes.recordset[0] as Record<string, unknown>;

          const keyObj = buildKeyObject(cfg, row);
          const oldDiff: Record<string, unknown> = { _key: keyObj };
          const newDiff: Record<string, unknown> = { _key: keyObj };
          for (const colName of updateCols) {
            if (existing[colName] !== row[colName]) {
              oldDiff[colName] = existing[colName];
              newDiff[colName] = row[colName];
            }
          }

          await logActivity(tx, {
            user_id: actor.user_id,
            username: actor.username,
            action_type: ACTION_TYPE.UBAH,
            resource_type: cfg.resourceType,
            resource_id: toLogResourceId(pkValues),
            old_values: oldDiff,
            new_values: newDiff,
            device,
            ip_address,
          });

          return row;
        }, 'smbd');

        sendSuccess(res, updated, 'Data berhasil diperbarui.');
      } catch (err) {
        forwardError(err, next);
      }
    });
  }

  // DELETE /smbd/{path}/:key
  if (cfg.allowDelete) {
    router.delete(`${basePath}/:key`, async (req: Request, res: Response, next: NextFunction) => {
      try {
        const pkValues = parseKeyParam(req.params.key, cfg);
        const { device, ip_address } = getRequestMeta(req);

        await withTransaction(async (tx) => {
          const actor = await getSmbdActor(tx, res);
          const findReq = new sql.Request(tx);
          const findWhere = buildPkWhere(findReq, cfg, pkValues, colMap);
          const existingRes = await findReq.query(
            `SELECT * FROM ${cfg.table} WHERE ${findWhere};`,
          );
          const existing = existingRes.recordset[0] as Record<string, unknown> | undefined;
          if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND);

          const delReq = new sql.Request(tx);
          const delWhere = buildPkWhere(delReq, cfg, pkValues, colMap);
          await delReq.query(`DELETE FROM ${cfg.table} WHERE ${delWhere};`);

          await logActivity(tx, {
            user_id: actor.user_id,
            username: actor.username,
            action_type: ACTION_TYPE.UBAH,
            resource_type: cfg.resourceType,
            resource_id: toLogResourceId(pkValues),
            old_values: { _key: buildKeyObject(cfg, existing), ...existing },
            new_values: { _dihapus: true },
            device,
            ip_address,
          });
        }, 'smbd');

        sendSuccess(res, null, 'Data berhasil dihapus.');
      } catch (err) {
        forwardError(err, next);
      }
    });
  }

  return router;
}