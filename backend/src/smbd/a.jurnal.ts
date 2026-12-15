import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import type { FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { getSmbdActor } from './context';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const router = Router();

// GET /smbd/journals?page=&from=&to=&q=
router.get('/journals', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;
    const from = typeof req.query.from === 'string' && req.query.from.trim() ? req.query.from.trim() : null;
    const to = typeof req.query.to === 'string' && req.query.to.trim() ? req.query.to.trim() : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const pool = await getPool('smbd');
    const countReq = pool.request();
    const dataReq = pool.request();
    const where: string[] = [];

    if (from) {
      countReq.input('from', sql.Date, from);
      dataReq.input('from', sql.Date, from);
      where.push('j.journal_date >= @from');
    }
    if (to) {
      countReq.input('to', sql.Date, to);
      dataReq.input('to', sql.Date, to);
      where.push('j.journal_date <= @to');
    }
    if (q) {
      countReq.input('q', sql.NVarChar(200), `%${q}%`);
      dataReq.input('q', sql.NVarChar(200), `%${q}%`);
      where.push('(j.journal_no LIKE @q OR j.description LIKE @q OR ISNULL(j.reference_no, \'\') LIKE @q)');
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRes = await countReq.query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM garment.journals j ${whereSql};`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query(`
      SELECT
        j.id,
        j.journal_no,
        j.journal_date,
        j.description,
        j.reference_type,
        j.reference_no,
        e.full_name AS created_by_name,
        ISNULL((SELECT SUM(jl.debit) FROM garment.journal_lines jl WHERE jl.journal_id = j.id), 0) AS total_debit
      FROM garment.journals j
      JOIN garment.employees e ON e.id = j.created_by
      ${whereSql}
      ORDER BY j.journal_date DESC, j.journal_no DESC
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
    next(mapSmbdSqlError(err) ?? err);
  }
});

// GET /smbd/journals/:id
router.get('/journals/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    const pool = await getPool('smbd');
    const headRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT
          j.id,
          j.journal_no,
          j.journal_date,
          j.description,
          j.reference_type,
          j.reference_no,
          e.full_name AS created_by_name
        FROM garment.journals j
        JOIN garment.employees e ON e.id = j.created_by
        WHERE j.id = @id;
      `);

    const header = headRes.recordset[0];
    if (!header) {
      throw smbdError(SMBD_ERROR.NOT_FOUND, 'Jurnal tidak ditemukan.');
    }

    const linesRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT
          jl.line_no,
          jl.account_code,
          a.account_name,
          jl.debit,
          jl.credit
        FROM garment.journal_lines jl
        JOIN garment.accounts a ON a.account_code = jl.account_code
        WHERE jl.journal_id = @id
        ORDER BY jl.line_no ASC;
      `);

    sendSuccess(res, { ...header, lines: linesRes.recordset });
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// POST /smbd/journals — validasi keseimbangan tetap di SP (ERR-JRN-01..06)
const createJournalSchema = z.object({
  journal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal jurnal wajib berformat YYYY-MM-DD.'),
  description: z.string().trim().min(1, 'Keterangan jurnal wajib diisi.').max(200),
  reference_type: z.preprocess((v) => (v === '' ? null : v), z.string().max(20).nullable().optional()),
  reference_no: z.preprocess((v) => (v === '' ? null : v), z.string().max(30).nullable().optional()),
  lines: z.array(
    z.object({
      account_code: z.string().trim().min(1),
      debit: z.coerce.number().min(0).default(0),
      credit: z.coerce.number().min(0).default(0),
    }),
  ),
});

router.post('/journals', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createJournalSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    const { device, ip_address } = getRequestMeta(req);
    const totalDebit = d.lines.reduce((s, l) => s + Number(l.debit || 0), 0);

    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const spRes = await new sql.Request(tx)
        .input('factory_id', sql.UniqueIdentifier, actor.factory_id)
        .input('created_by', sql.UniqueIdentifier, actor.employee_id)
        .input('journal_date', sql.Date, d.journal_date)
        .input('description', sql.NVarChar(200), d.description)
        .input('lines', sql.NVarChar(sql.MAX), JSON.stringify(d.lines))
        .input('reference_type', sql.VarChar(20), d.reference_type ?? null)
        .input('reference_no', sql.VarChar(30), d.reference_no ?? null)
        .output('journal_id', sql.UniqueIdentifier)
        .output('journal_no', sql.Char(11))
        .execute('garment.sp_post_journal');

      const journalId = String(spRes.output.journal_id ?? '');
      const journalNo = String(spRes.output.journal_no ?? '').trim();

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.journals',
        resource_id: journalId,
        new_values: { journal_no: journalNo, total: totalDebit },
        device,
        ip_address,
      });

      return { journal_id: journalId, journal_no: journalNo };
    }, 'smbd');

    sendSuccess(
      res,
      created,
      `Jurnal ${created.journal_no} berhasil diposting.`,
      undefined,
      201,
    );
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// GET /smbd/accounts (COA bertingkat)
router.get('/accounts', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const pool = await getPool('smbd');
    const result = await pool.request().query(`
      WITH coa AS (
        SELECT account_code, parent_code, account_name, account_type, 0 AS depth
        FROM garment.accounts
        WHERE parent_code IS NULL
        UNION ALL
        SELECT a.account_code, a.parent_code, a.account_name, a.account_type, c.depth + 1
        FROM garment.accounts a
        JOIN coa c ON c.account_code = a.parent_code
      )
      SELECT account_code, parent_code, account_name, account_type, depth
      FROM coa
      ORDER BY account_code ASC;
    `);
    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// GET /smbd/trial-balance?from=&to=
router.get('/trial-balance', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const from = typeof req.query.from === 'string' && req.query.from.trim() ? req.query.from.trim() : null;
    const to = typeof req.query.to === 'string' && req.query.to.trim() ? req.query.to.trim() : null;

    const pool = await getPool('smbd');
    const request = pool.request();
    const dateConds: string[] = [];
    if (from) {
      request.input('from', sql.Date, from);
      dateConds.push('j.journal_date >= @from');
    }
    if (to) {
      request.input('to', sql.Date, to);
      dateConds.push('j.journal_date <= @to');
    }
    const dateWhere = dateConds.length > 0 ? `WHERE ${dateConds.join(' AND ')}` : '';

    const result = await request.query(`
      SELECT
        a.account_code,
        a.account_name,
        a.account_type,
        ISNULL(SUM(jl.debit), 0) AS total_debit,
        ISNULL(SUM(jl.credit), 0) AS total_credit,
        ISNULL(SUM(jl.debit), 0) - ISNULL(SUM(jl.credit), 0) AS balance
      FROM garment.accounts a
      LEFT JOIN (
        SELECT jl.account_code, jl.debit, jl.credit
        FROM garment.journal_lines jl
        JOIN garment.journals j ON j.id = jl.journal_id
        ${dateWhere}
      ) jl ON jl.account_code = a.account_code
      GROUP BY a.account_code, a.account_name, a.account_type
      HAVING ISNULL(SUM(jl.debit), 0) <> 0 OR ISNULL(SUM(jl.credit), 0) <> 0
      ORDER BY a.account_code ASC;
    `);

    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;
