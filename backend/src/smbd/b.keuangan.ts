import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE, PAYMENT_METHOD } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import { AppError, type FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { B_ERRORS } from './b.errors';
import { getSmbdActor } from './context';
import { createCrudRouter } from './crud';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const router = Router();

const isUuid = (v: string): boolean => z.string().uuid().safeParse(v).success;

/** Format UUID di parameter path dicek dulu supaya input asal tidak menjadi error 500. */
function requireUuidParam(value: string, notFoundMessage: string): string {
  if (!isUuid(value)) throw smbdError(SMBD_ERROR.NOT_FOUND, notFoundMessage);
  return value;
}

function keuError(code: string, customMsg?: string): AppError {
  const def = B_ERRORS[code];
  return new AppError(def?.status ?? 422, code, customMsg ?? def?.message ?? 'Kesalahan keuangan.');
}

// ---------------------------------------------------------------------------
// 1. Invoice Penjualan
// ---------------------------------------------------------------------------
router.get('/invoices', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;
    const status = typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const pool = await getPool('smbd');
    const countReq = pool.request();
    const dataReq = pool.request();
    const where: string[] = [];

    if (status) {
      countReq.input('status', sql.VarChar(11), status);
      dataReq.input('status', sql.VarChar(11), status);
      where.push('i.status = @status');
    }
    if (q) {
      countReq.input('q', sql.NVarChar(200), `%${q}%`);
      dataReq.input('q', sql.NVarChar(200), `%${q}%`);
      where.push('(i.invoice_no LIKE @q OR o.order_code LIKE @q OR b.buyer_name LIKE @q)');
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRes = await countReq.query<{ total: number }>(`
      SELECT COUNT(*) AS total
      FROM garment.sales_invoices i
      JOIN garment.orders o ON o.id = i.order_id
      JOIN garment.buyers b ON b.id = o.buyer_id
      ${whereSql};
    `);
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query(`
      SELECT
        i.id,
        i.invoice_no,
        i.order_id,
        o.order_code,
        o.level_code,
        b.buyer_name,
        i.invoice_type,
        i.currency,
        i.subtotal,
        i.discount,
        i.vat_amount,
        (i.subtotal - i.discount + i.vat_amount) AS total,
        ISNULL((SELECT SUM(p.amount) FROM garment.payments p WHERE p.invoice_id = i.id AND p.status = 'BERHASIL'), 0) AS paid,
        (i.subtotal - i.discount + i.vat_amount) -
          ISNULL((SELECT SUM(p.amount) FROM garment.payments p WHERE p.invoice_id = i.id AND p.status = 'BERHASIL'), 0) AS outstanding,
        i.due_date,
        i.status,
        i.created_at
      FROM garment.sales_invoices i
      JOIN garment.orders o ON o.id = i.order_id
      JOIN garment.buyers b ON b.id = o.buyer_id
      ${whereSql}
      ORDER BY i.created_at DESC, i.invoice_no DESC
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

router.get('/invoices/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = requireUuidParam(req.params.id, 'Invoice tidak ditemukan.');
    const pool = await getPool('smbd');
    const headRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT
          i.*,
          o.order_code,
          o.level_code,
          b.buyer_name,
          (i.subtotal - i.discount + i.vat_amount) AS total,
          ISNULL((SELECT SUM(p.amount) FROM garment.payments p WHERE p.invoice_id = i.id AND p.status = 'BERHASIL'), 0) AS paid
        FROM garment.sales_invoices i
        JOIN garment.orders o ON o.id = i.order_id
        JOIN garment.buyers b ON b.id = o.buyer_id
        WHERE i.id = @id;
      `);

    const header = headRes.recordset[0];
    if (!header) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Invoice tidak ditemukan.');

    const payRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT p.*, ba.bank_name, ba.account_no
        FROM garment.payments p
        JOIN garment.company_bank_accounts ba ON ba.id = p.bank_account_id
        WHERE p.invoice_id = @id
        ORDER BY p.paid_date DESC;
      `);

    sendSuccess(res, {
      ...header,
      outstanding: Number(header.total) - Number(header.paid),
      payments: payRes.recordset,
    });
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const issueInvoiceSchema = z.object({
  // Untuk DENDA, order diambil dari data pembatalan sehingga order_id boleh kosong.
  order_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid('Order wajib dipilih.').nullable().optional()),
  invoice_type: z.enum(['DP', 'PELUNASAN', 'DENDA']),
  subtotal: z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().nullable().optional()),
  discount: z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : Number(v)), z.number().min(0).default(0)),
  vat_amount: z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().nullable().optional()),
  due_date: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  shipment_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  cancellation_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
}).superRefine((v, ctx) => {
  if (v.invoice_type === 'DENDA') {
    if (!v.cancellation_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['cancellation_id'], message: 'Pembatalan wajib dipilih untuk invoice denda.' });
    }
  } else if (!v.order_id) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['order_id'], message: 'Order wajib dipilih.' });
  }
});

router.post('/invoices', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = issueInvoiceSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    const { device, ip_address } = getRequestMeta(req);

    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);

      // DENDA: order_id diambil dari pembatalan yang dipilih (order berstatus DIBATALKAN),
      // karena order dibatalkan tidak muncul di pilihan orders-billable.
      let orderId = d.order_id ?? null;
      if (d.invoice_type === 'DENDA') {
        const cancelRes = await new sql.Request(tx)
          .input('cancellation_id', sql.UniqueIdentifier, d.cancellation_id)
          .query<{ order_id: string }>(
            `SELECT CAST(order_id AS VARCHAR(36)) AS order_id FROM garment.order_cancellations WHERE id = @cancellation_id;`,
          );
        const cancelOrderId = cancelRes.recordset[0]?.order_id ?? null;
        if (!cancelOrderId || (orderId && orderId.toLowerCase() !== cancelOrderId.toLowerCase())) {
          throw keuError('ERR-KEU-03');
        }
        orderId = cancelOrderId;
      }

      const spRes = await new sql.Request(tx)
        .input('order_id', sql.UniqueIdentifier, orderId)
        .input('invoice_type', sql.VarChar(9), d.invoice_type)
        .input('subtotal', sql.Decimal(16, 2), d.subtotal ?? null)
        .input('discount', sql.Decimal(16, 2), d.discount ?? 0)
        .input('vat_amount', sql.Decimal(16, 2), d.vat_amount ?? null)
        .input('due_date', sql.Date, d.due_date ?? null)
        .input('shipment_id', sql.UniqueIdentifier, d.shipment_id ?? null)
        .input('cancellation_id', sql.UniqueIdentifier, d.cancellation_id ?? null)
        .output('invoice_id', sql.UniqueIdentifier)
        .output('invoice_no', sql.Char(12))
        .output('result', sql.VarChar(20))
        .execute('garment.sp_issue_invoice');

      const result = String(spRes.output.result ?? '');
      if (result !== 'SUCCESS') {
        switch (result) {
          case 'NOT_FOUND':
            throw smbdError(SMBD_ERROR.NOT_FOUND, 'Order tidak ditemukan.');
          case 'INVALID_TYPE':
            throw keuError('ERR-KEU-01');
          case 'ORDER_NOT_BILLABLE':
            throw keuError('ERR-KEU-02');
          case 'INVALID_CANCELLATION':
            throw keuError('ERR-KEU-03');
          case 'INVALID_SHIPMENT':
            throw keuError('ERR-KEU-04');
          case 'INVALID_AMOUNT':
            throw keuError(
              'ERR-KEU-05',
              'Nilai invoice tidak valid: subtotal harus lebih dari 0 dan diskon tidak melebihi subtotal.',
            );
          default:
            throw smbdError(SMBD_ERROR.RULE_REJECTED, `Gagal menerbitkan invoice (${result}).`);
        }
      }

      const invoiceId = String(spRes.output.invoice_id ?? '');
      const invoiceNo = String(spRes.output.invoice_no ?? '').trim();

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.sales_invoices',
        resource_id: invoiceId,
        new_values: { invoice_no: invoiceNo, order_id: orderId, invoice_type: d.invoice_type, subtotal: d.subtotal },
        device,
        ip_address,
      });

      return { invoice_id: invoiceId, invoice_no: invoiceNo };
    }, 'smbd');

    sendSuccess(
      res,
      created,
      `Invoice ${created.invoice_no} berhasil diterbitkan.`,
      undefined,
      201,
    );
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 2. Pembayaran
// ---------------------------------------------------------------------------
router.get('/payments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;
    const direction = typeof req.query.direction === 'string' && req.query.direction.trim() ? req.query.direction.trim() : null;
    const status = typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const pool = await getPool('smbd');
    const countReq = pool.request();
    const dataReq = pool.request();
    const where: string[] = [];

    if (direction) {
      countReq.input('direction', sql.VarChar(6), direction);
      dataReq.input('direction', sql.VarChar(6), direction);
      where.push('p.direction = @direction');
    }
    if (status) {
      countReq.input('status', sql.VarChar(8), status);
      dataReq.input('status', sql.VarChar(8), status);
      where.push('p.status = @status');
    }
    if (q) {
      countReq.input('q', sql.NVarChar(200), `%${q}%`);
      dataReq.input('q', sql.NVarChar(200), `%${q}%`);
      where.push(`(
        p.reference_no LIKE @q
        OR ISNULL(i.invoice_no, '') LIKE @q
        OR ISNULL(sb.supplier_invoice_no, '') LIKE @q
        OR ISNULL(oc_ord.order_code, '') LIKE @q
      )`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const baseJoin = `
      FROM garment.payments p
      JOIN garment.company_bank_accounts ba ON ba.id = p.bank_account_id
      LEFT JOIN garment.sales_invoices i ON i.id = p.invoice_id
      LEFT JOIN garment.supplier_bills sb ON sb.id = p.bill_id
      LEFT JOIN garment.order_cancellations oc ON oc.id = p.cancellation_id
      LEFT JOIN garment.orders oc_ord ON oc_ord.id = oc.order_id
    `;

    const countRes = await countReq.query<{ total: number }>(
      `SELECT COUNT(*) AS total ${baseJoin} ${whereSql};`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query(`
      SELECT
        p.id,
        p.paid_date,
        p.direction,
        CASE
          WHEN p.invoice_id IS NOT NULL THEN CONCAT(N'Invoice ', i.invoice_no)
          WHEN p.bill_id IS NOT NULL THEN CONCAT(N'Tagihan ', sb.supplier_invoice_no)
          ELSE CONCAT(N'Refund ', oc_ord.order_code)
        END AS target_label,
        p.amount,
        p.currency,
        p.payment_method,
        p.reference_no,
        CONCAT(ba.bank_name, N' ', ba.account_no) AS bank_account_label,
        p.status
      ${baseJoin}
      ${whereSql}
      ORDER BY p.paid_date DESC, p.id DESC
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

const recordPaymentSchema = z.object({
  target_type: z.enum(['INVOICE', 'BILL', 'REFUND']),
  target_id: z.string().uuid('Tujuan pembayaran wajib dipilih.'),
  bank_account_id: z.string().uuid('Rekening perusahaan wajib dipilih.'),
  amount: z.coerce.number().positive('Jumlah pembayaran harus lebih dari 0.'),
  payment_method: z.enum(PAYMENT_METHOD),
  reference_no: z.string().trim().min(1, 'Nomor referensi wajib diisi.').max(30),
  paid_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal bayar berformat YYYY-MM-DD.'),
  currency: z.preprocess((v) => (v === '' ? null : v), z.string().length(3).nullable().optional()),
  exchange_rate: z.coerce.number().positive().optional().default(1),
  status: z.enum(['BERHASIL', 'GAGAL', 'PENDING']).optional().default('BERHASIL'),
});

router.post('/payments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = recordPaymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    const { device, ip_address } = getRequestMeta(req);

    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const spRes = await new sql.Request(tx)
        .input('bank_account_id', sql.UniqueIdentifier, d.bank_account_id)
        .input('amount', sql.Decimal(16, 2), d.amount)
        .input('payment_method', sql.VarChar(8), d.payment_method)
        .input('reference_no', sql.VarChar(30), d.reference_no)
        .input('paid_date', sql.Date, d.paid_date)
        .input('invoice_id', sql.UniqueIdentifier, d.target_type === 'INVOICE' ? d.target_id : null)
        .input('bill_id', sql.UniqueIdentifier, d.target_type === 'BILL' ? d.target_id : null)
        .input('cancellation_id', sql.UniqueIdentifier, d.target_type === 'REFUND' ? d.target_id : null)
        .input('currency', sql.Char(3), d.currency ?? null)
        .input('exchange_rate', sql.Decimal(12, 4), d.exchange_rate ?? 1)
        .input('status', sql.VarChar(8), d.status ?? 'BERHASIL')
        .output('payment_id', sql.UniqueIdentifier)
        .output('result', sql.VarChar(20))
        .execute('garment.sp_record_payment');

      const result = String(spRes.output.result ?? '');
      if (result !== 'SUCCESS') {
        switch (result) {
          case 'INVALID_TARGET':
            throw keuError('ERR-KEU-06');
          case 'INVALID_AMOUNT':
            throw keuError(
              'ERR-KEU-05',
              'Jumlah, metode, nomor referensi, dan tanggal pembayaran wajib diisi dengan benar.',
            );
          case 'INVALID_BANK':
            throw keuError('ERR-KEU-07');
          case 'NOT_FOUND':
            throw smbdError(SMBD_ERROR.NOT_FOUND, 'Tagihan tidak ditemukan.');
          case 'ALREADY_PAID':
            throw keuError('ERR-KEU-08');
          case 'METHOD_NOT_ALLOWED':
            throw keuError('ERR-KEU-09');
          case 'EXCEEDS_BALANCE':
            throw keuError('ERR-KEU-10');
          default:
            throw smbdError(SMBD_ERROR.RULE_REJECTED, `Gagal mencatat pembayaran (${result}).`);
        }
      }

      const paymentId = String(spRes.output.payment_id ?? '');
      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.payments',
        resource_id: paymentId,
        new_values: {
          target_type: d.target_type,
          target_id: d.target_id,
          amount: d.amount,
          payment_method: d.payment_method,
          reference_no: d.reference_no,
        },
        device,
        ip_address,
      });

      return { payment_id: paymentId };
    }, 'smbd');

    sendSuccess(res, created, 'Pembayaran berhasil dicatat.', undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 3. Tagihan Supplier (supplier_bills — CRUD tambah saja)
// ---------------------------------------------------------------------------
router.use(
  createCrudRouter({
    path: 'supplier-bills',
    table: 'garment.supplier_bills',
    resourceType: 'garment.supplier_bills',
    pk: ['id'],
    columns: [
      { name: 'po_id', label: 'Purchase Order', type: 'uuid', required: true, options: 'purchase-orders-approved' },
      { name: 'supplier_invoice_no', label: 'No. Invoice Supplier', type: 'string', required: true, max: 30 },
      { name: 'bill_date', label: 'Tanggal Tagihan', type: 'date', required: true },
      { name: 'due_date', label: 'Jatuh Tempo', type: 'date', required: true },
      { name: 'currency', label: 'Mata Uang', type: 'string', required: true, max: 3 },
      { name: 'total', label: 'Total', type: 'decimal', required: true, min: 0.01 },
    ],
    listSql: `
      SELECT sb.*, CONCAT(po.po_no, N' — ', s.supplier_name) AS po_label
      FROM garment.supplier_bills sb
      JOIN garment.purchase_orders po ON po.id = sb.po_id
      JOIN garment.suppliers s ON s.id = po.supplier_id
    `,
    searchColumns: ['supplier_invoice_no', 'po_label'],
    orderBy: 'bill_date DESC',
    allowCreate: true,
    allowUpdate: false,
    allowDelete: false,
  }),
);

// ---------------------------------------------------------------------------
// 4. Pajak (taxes + PATCH /taxes/:id/deposit)
// ---------------------------------------------------------------------------
router.get('/taxes', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const pool = await getPool('smbd');
    const result = await pool.request().query(`
      SELECT
        t.id,
        tt.tax_name,
        tt.rate_pct,
        t.tax_year,
        t.tax_month,
        t.tax_base_amount,
        CAST(t.tax_base_amount * tt.rate_pct / 100.0 AS DECIMAL(16,2)) AS tax_amount,
        t.tax_invoice_no,
        t.reference_type,
        t.reference_no,
        t.ntpn,
        t.status,
        t.deposit_date
      FROM garment.taxes t
      JOIN garment.tax_types tt ON tt.id = t.tax_type_id
      ORDER BY t.tax_year DESC, t.tax_month DESC, t.id DESC;
    `);
    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const depositTaxSchema = z.object({
  ntpn: z.string().trim().min(1, 'NTPN wajib diisi.').max(20),
  deposit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal setor berformat YYYY-MM-DD.'),
});

router.patch('/taxes/:id/deposit', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = requireUuidParam(req.params.id, 'Data pajak tidak ditemukan.');
    const parsed = depositTaxSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    const { device, ip_address } = getRequestMeta(req);

    const updated = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const findRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query(`SELECT * FROM garment.taxes WHERE id = @id;`);
      const existing = findRes.recordset[0] as Record<string, unknown> | undefined;
      if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Data pajak tidak ditemukan.');
      if (existing.status === 'DISETOR') {
        throw smbdError(SMBD_ERROR.RULE_REJECTED, 'Pajak ini sudah disetor dan tidak dapat disetor ulang.');
      }

      const updRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .input('ntpn', sql.VarChar(20), d.ntpn)
        .input('deposit_date', sql.Date, d.deposit_date)
        .query(`
          UPDATE garment.taxes
          SET status = 'DISETOR', ntpn = @ntpn, deposit_date = @deposit_date
          WHERE id = @id;
          SELECT * FROM garment.taxes WHERE id = @id;
        `);
      const row = updRes.recordset[0] as Record<string, unknown>;

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.UBAH,
        resource_type: 'garment.taxes',
        resource_id: id.slice(0, 36),
        old_values: { status: existing.status, ntpn: existing.ntpn, deposit_date: existing.deposit_date },
        new_values: { status: 'DISETOR', ntpn: d.ntpn, deposit_date: d.deposit_date },
        device,
        ip_address,
      });

      return row;
    }, 'smbd');

    sendSuccess(res, updated, 'Setoran pajak berhasil dicatat.');
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;
