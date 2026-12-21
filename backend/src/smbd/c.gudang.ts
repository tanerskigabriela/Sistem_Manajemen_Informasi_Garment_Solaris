import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import { AppError, type FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { sqlErrorNumber } from '../utils/sql-error';
import { withTransaction } from '../utils/transaction';
import { C_ERRORS } from './c.errors';
import { getSmbdActor } from './context';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = Router();

function gdgError(code: string): AppError {
  const def = C_ERRORS[code];
  return new AppError(def?.status ?? 422, code, def?.message ?? 'Kesalahan gudang.');
}

// ---------------------------------------------------------------------------
// 1. Purchase Orders
// ---------------------------------------------------------------------------
router.get('/purchase-orders', async (req: Request, res: Response, next: NextFunction) => {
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
      countReq.input('status', sql.VarChar(17), status);
      dataReq.input('status', sql.VarChar(17), status);
      where.push('po.status = @status');
    }
    if (q) {
      countReq.input('q', sql.NVarChar(200), `%${q}%`);
      dataReq.input('q', sql.NVarChar(200), `%${q}%`);
      where.push('(po.po_no LIKE @q OR s.supplier_name LIKE @q)');
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRes = await countReq.query<{ total: number }>(`
      SELECT COUNT(*) AS total
      FROM garment.purchase_orders po
      JOIN garment.suppliers s ON s.id = po.supplier_id
      ${whereSql};
    `);
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query(`
      SELECT
        po.id,
        po.po_no,
        po.supplier_id,
        s.supplier_name,
        po.po_date,
        po.required_date,
        po.currency,
        po.incoterm,
        po.status,
        ISNULL((SELECT SUM(poi.ordered_qty * poi.unit_price) FROM garment.purchase_order_items poi WHERE poi.po_id = po.id), 0) AS total
      FROM garment.purchase_orders po
      JOIN garment.suppliers s ON s.id = po.supplier_id
      ${whereSql}
      ORDER BY po.po_date DESC, po.po_no DESC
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

// Revisi C4: saran jumlah pesan dari kebutuhan BOM order (garment.fn_po_suggestion).
// Didaftarkan SEBELUM /purchase-orders/:id supaya "suggestion" tidak dianggap id.
router.get('/purchase-orders/suggestion', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orderId = typeof req.query.order_id === 'string' ? req.query.order_id.trim() : '';
    const supplierId = typeof req.query.supplier_id === 'string' ? req.query.supplier_id.trim() : '';
    const errors: FieldError[] = [];
    if (!UUID_RE.test(orderId)) errors.push({ field: 'order_id', message: 'Order wajib dipilih.' });
    if (!UUID_RE.test(supplierId)) errors.push({ field: 'supplier_id', message: 'Supplier wajib dipilih.' });
    if (errors.length > 0) throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);

    const pool = await getPool('smbd');
    const result = await pool
      .request()
      .input('order_id', sql.UniqueIdentifier, orderId)
      .input('supplier_id', sql.UniqueIdentifier, supplierId)
      .query(`
        SELECT * FROM garment.fn_po_suggestion(@order_id, @supplier_id)
        ORDER BY is_offered DESC, material_code;
      `);
    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

router.get('/purchase-orders/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    if (!UUID_RE.test(id)) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Purchase order tidak ditemukan.');
    const pool = await getPool('smbd');
    const headRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT po.*, s.supplier_name, e.full_name AS created_by_name, ap.full_name AS approved_by_name
        FROM garment.purchase_orders po
        JOIN garment.suppliers s ON s.id = po.supplier_id
        JOIN garment.employees e ON e.id = po.created_by
        LEFT JOIN garment.employees ap ON ap.id = po.approved_by
        WHERE po.id = @id;
      `);
    const header = headRes.recordset[0];
    if (!header) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Purchase Order tidak ditemukan.');

    const itemsRes = await pool
      .request()
      .input('id', sql.UniqueIdentifier, id)
      .query(`
        SELECT
          poi.id,
          poi.material_id,
          rm.material_code,
          rm.material_name,
          rm.unit,
          poi.ordered_qty,
          poi.unit_price,
          ISNULL((SELECT SUM(ri.received_qty - ri.rejected_qty) FROM garment.material_receipt_items ri WHERE ri.po_item_id = poi.id), 0) AS received_qty
        FROM garment.purchase_order_items poi
        JOIN garment.raw_materials rm ON rm.id = poi.material_id
        WHERE poi.po_id = @id
        ORDER BY rm.material_code;
      `);

    sendSuccess(res, { ...header, items: itemsRes.recordset });
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const createPoSchema = z.object({
  supplier_id: z.string().uuid('Supplier wajib dipilih.'),
  order_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  required_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal dibutuhkan berformat YYYY-MM-DD.'),
  incoterm: z.preprocess((v) => (v === '' ? null : v), z.enum(['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP']).nullable().optional()),
  // Revisi C2: mata uang dan harga satuan TIDAK diambil dari form, tetapi dari
  // garment.supplier_materials (harga penawaran supplier). Isian lama diabaikan.
  exchange_rate: z.coerce.number().positive().optional().default(1),
  items: z
    .array(
      z.object({
        material_id: z.string().uuid('Bahan baku wajib dipilih.'),
        ordered_qty: z.coerce.number().positive('Jumlah pesan harus lebih dari 0.'),
      }),
    )
    .min(1, 'Minimal satu item bahan baku harus ditambahkan.'),
});

router.post('/purchase-orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createPoSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    const matIds = d.items.map((i) => i.material_id);
    if (new Set(matIds).size !== matIds.length) {
      throw smbdError(SMBD_ERROR.VALIDATION, 'Bahan baku tidak boleh ganda dalam satu PO.', [
        { field: 'items', message: 'Terdapat bahan baku ganda.' },
      ]);
    }

    // Revisi C2: harga satuan dan mata uang diambil dari harga penawaran supplier.
    const offerReq = (await getPool('smbd')).request().input('supplier_id', sql.UniqueIdentifier, d.supplier_id);
    const matParams = matIds.map((id, idx) => {
      offerReq.input(`m_${idx}`, sql.UniqueIdentifier, id);
      return `@m_${idx}`;
    });
    const offerRes = await offerReq.query<{
      material_id: string;
      offer_price: number;
      currency: string;
      minimum_order: number;
    }>(`
      SELECT CAST(material_id AS VARCHAR(36)) AS material_id, offer_price, currency, minimum_order
      FROM garment.supplier_materials
      WHERE supplier_id = @supplier_id AND material_id IN (${matParams.join(', ')});
    `);
    const offers = new Map(offerRes.recordset.map((o) => [o.material_id.toLowerCase(), o]));

    const offerErrors: FieldError[] = [];
    d.items.forEach((it, idx) => {
      const o = offers.get(it.material_id.toLowerCase());
      if (!o) {
        offerErrors.push({
          field: `items.${idx}.material_id`,
          message: 'Bahan ini belum punya harga penawaran dari supplier tersebut (Master Produksi > Harga Supplier).',
        });
      } else if (it.ordered_qty < Number(o.minimum_order)) {
        offerErrors.push({
          field: `items.${idx}.ordered_qty`,
          message: `Jumlah pesan minimal ${Number(o.minimum_order)} sesuai minimum pesan supplier.`,
        });
      }
    });
    if (offerErrors.length > 0) {
      throw smbdError(SMBD_ERROR.VALIDATION, offerErrors[0].message, offerErrors);
    }
    const currencies = new Set(offerRes.recordset.map((o) => o.currency.trim()));
    if (currencies.size > 1) {
      throw smbdError(SMBD_ERROR.VALIDATION, 'Harga penawaran bahan dalam satu PO harus memakai mata uang yang sama.', [
        { field: 'items', message: 'Mata uang harga penawaran berbeda-beda.' },
      ]);
    }
    const poCurrency = [...currencies][0] ?? 'IDR';
    const poRate = poCurrency === 'IDR' ? 1 : d.exchange_rate;

    const { device, ip_address } = getRequestMeta(req);
    // tanggal lokal (WIB), bukan UTC, supaya PO sebelum jam 07.00 tidak tercatat kemarin
    const nowD = new Date();
    const today = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;

    // Retry maks 3x bila terjadi UNIQUE violation (2627/2601) pada po_no
    let created: { id: string; po_no: string } | null = null;
    let lastErr: unknown = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        created = await withTransaction(async (tx) => {
          const actor = await getSmbdActor(tx, res);
          const noRes = await new sql.Request(tx)
            .input('at', sql.Date, today)
            .query<{ po_no: string | null }>(`SELECT app.fn_next_doc_no('PO', @at) AS po_no;`);
          const poNo = noRes.recordset[0]?.po_no;
          if (!poNo) {
            throw smbdError(SMBD_ERROR.RULE_REJECTED, 'Nomor PO bulan ini habis.');
          }

          const insRes = await new sql.Request(tx)
            .input('po_no', sql.Char(11), poNo)
            .input('supplier_id', sql.UniqueIdentifier, d.supplier_id)
            .input('factory_id', sql.UniqueIdentifier, actor.factory_id)
            .input('order_id', sql.UniqueIdentifier, d.order_id ?? null)
            .input('created_by', sql.UniqueIdentifier, actor.employee_id)
            .input('po_date', sql.Date, today)
            .input('required_date', sql.Date, d.required_date)
            .input('incoterm', sql.VarChar(3), d.incoterm ?? null)
            .input('currency', sql.Char(3), poCurrency)
            .input('exchange_rate', sql.Decimal(12, 4), poRate)
            .query<{ id: string }>(`
              -- OUTPUT wajib INTO karena tabel punya trigger (error 334)
              DECLARE @new TABLE (id UNIQUEIDENTIFIER);
              INSERT INTO garment.purchase_orders
                (po_no, supplier_id, factory_id, order_id, created_by, po_date, required_date, incoterm, currency, exchange_rate, status)
              OUTPUT INSERTED.id INTO @new (id)
              VALUES
                (@po_no, @supplier_id, @factory_id, @order_id, @created_by, @po_date, @required_date, @incoterm, @currency, @exchange_rate, 'DRAF');
              SELECT id FROM @new;
            `);

          const poId = insRes.recordset[0].id;
          for (const item of d.items) {
            await new sql.Request(tx)
              .input('po_id', sql.UniqueIdentifier, poId)
              .input('material_id', sql.UniqueIdentifier, item.material_id)
              .input('ordered_qty', sql.Decimal(12, 2), item.ordered_qty)
              .input('unit_price', sql.Decimal(16, 2), Number(offers.get(item.material_id.toLowerCase())?.offer_price))
              .query(`
                INSERT INTO garment.purchase_order_items (po_id, material_id, ordered_qty, unit_price)
                VALUES (@po_id, @material_id, @ordered_qty, @unit_price);
              `);
          }

          await logActivity(tx, {
            user_id: actor.user_id,
            username: actor.username,
            action_type: ACTION_TYPE.TAMBAH,
            resource_type: 'garment.purchase_orders',
            resource_id: poId,
            new_values: {
              po_no: poNo,
              supplier_id: d.supplier_id,
              order_id: d.order_id ?? null,
              currency: poCurrency,
              item_count: d.items.length,
              price_source: 'garment.supplier_materials',
            },
            device,
            ip_address,
          });

          return { id: poId, po_no: poNo };
        }, 'smbd');
        break;
      } catch (err) {
        lastErr = err;
        const num = sqlErrorNumber(err);
        if ((num === 2627 || num === 2601) && attempt < 3) {
          continue;
        }
        throw err;
      }
    }

    if (!created) throw lastErr;
    sendSuccess(res, created, `Purchase Order ${created.po_no} berhasil dibuat.`, undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

router.post('/purchase-orders/:id/approve', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    if (!UUID_RE.test(id)) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Purchase order tidak ditemukan.');
    const { device, ip_address } = getRequestMeta(req);

    const approved = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const findRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query<{ id: string; po_no: string; status: string }>(
          `SELECT id, po_no, status FROM garment.purchase_orders WITH (UPDLOCK, ROWLOCK) WHERE id = @id;`,
        );
      const po = findRes.recordset[0];
      if (!po) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Purchase Order tidak ditemukan.');
      if (po.status !== 'DRAF') {
        throw gdgError('ERR-GDG-01');
      }

      await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .input('approved_by', sql.UniqueIdentifier, actor.employee_id)
        .query(`
          UPDATE garment.purchase_orders
          SET status = 'DISETUJUI', approved_by = @approved_by
          WHERE id = @id;
        `);

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.SETUJU,
        resource_type: 'garment.purchase_orders',
        resource_id: id,
        old_values: { status: 'DRAF' },
        new_values: { status: 'DISETUJUI' },
        device,
        ip_address,
      });

      return { id: po.id, po_no: po.po_no, status: 'DISETUJUI' };
    }, 'smbd');

    sendSuccess(res, approved, `PO ${approved.po_no} berhasil disetujui.`);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 2. Penerimaan Bahan (sp_receive_material)
// ---------------------------------------------------------------------------
router.get('/receipts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;

    const pool = await getPool('smbd');
    const countRes = await pool.request().query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM garment.material_receipts;`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    const dataRes = await pool
      .request()
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, perPage)
      .query(`
        SELECT
          mr.id,
          mr.supplier_delivery_note_no,
          po.po_no,
          s.supplier_name,
          w.warehouse_name,
          mr.arrival_date,
          e.full_name AS received_by_name,
          (SELECT COUNT(*) FROM garment.material_receipt_items ri WHERE ri.receipt_id = mr.id) AS item_count
        FROM garment.material_receipts mr
        JOIN garment.purchase_orders po ON po.id = mr.po_id
        JOIN garment.suppliers s ON s.id = po.supplier_id
        JOIN garment.warehouses w ON w.id = mr.warehouse_id
        JOIN garment.employees e ON e.id = mr.received_by
        ORDER BY mr.arrival_date DESC, mr.id DESC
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

const createReceiptSchema = z.object({
  po_id: z.string().uuid('PO wajib dipilih.'),
  warehouse_id: z.string().uuid('Gudang wajib dipilih.'),
  supplier_delivery_note_no: z.string().trim().min(1, 'No. surat jalan supplier wajib diisi.').max(30),
  arrival_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tiba berformat YYYY-MM-DD.'),
  items: z
    .array(
      z.object({
        po_item_id: z.string().uuid('Item PO wajib dipilih.'),
        origin_country: z.string().length(2, 'Negara asal harus 2 huruf ISO.'),
        batch_no: z.string().trim().min(1, 'No. batch wajib diisi.').max(30),
        received_qty: z.coerce.number().positive('Jumlah diterima harus > 0.'),
        rejected_qty: z.coerce.number().min(0).default(0),
        location_id: z.string().uuid('Lokasi rak wajib dipilih.'),
      }),
    )
    .min(1, 'Minimal satu baris barang diterima.'),
});

router.post('/receipts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createReceiptSchema.safeParse(req.body ?? {});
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
        .input('po_id', sql.UniqueIdentifier, d.po_id)
        .input('warehouse_id', sql.UniqueIdentifier, d.warehouse_id)
        .input('employee_id', sql.UniqueIdentifier, actor.employee_id)
        .input('supplier_delivery_note_no', sql.VarChar(30), d.supplier_delivery_note_no)
        .input('arrival_date', sql.Date, d.arrival_date)
        .input('items', sql.NVarChar(sql.MAX), JSON.stringify(d.items))
        .output('receipt_id', sql.UniqueIdentifier)
        .output('result', sql.VarChar(20))
        .execute('garment.sp_receive_material');

      const result = String(spRes.output.result ?? '');
      if (result !== 'SUCCESS') {
        if (result === 'PO_NOT_APPROVED') throw gdgError('ERR-GDG-02');
        if (result === 'INVALID_ITEMS') throw gdgError('ERR-GDG-03');
        throw smbdError(SMBD_ERROR.RULE_REJECTED, `Gagal mencatat penerimaan (${result}).`);
      }

      const receiptId = String(spRes.output.receipt_id ?? '');
      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.material_receipts',
        resource_id: receiptId,
        new_values: {
          po_id: d.po_id,
          supplier_delivery_note_no: d.supplier_delivery_note_no,
          item_count: d.items.length,
        },
        device,
        ip_address,
      });

      return { receipt_id: receiptId };
    }, 'smbd');

    sendSuccess(res, created, 'Penerimaan bahan berhasil dicatat dan stok diperbarui.', undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 3. Stok (v_stock_summary)
// ---------------------------------------------------------------------------
router.get('/stocks', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const type = typeof req.query.type === 'string' && req.query.type.trim() ? req.query.type.trim() : null;
    const warehouseId = typeof req.query.warehouse_id === 'string' && req.query.warehouse_id.trim() ? req.query.warehouse_id.trim() : null;
    const belowMin = req.query.below_minimum === '1' || req.query.below_minimum === 'true';
    if (warehouseId && !UUID_RE.test(warehouseId)) {
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, [
        { field: 'warehouse_id', message: 'Gudang harus berupa UUID yang valid.' },
      ]);
    }

    const pool = await getPool('smbd');
    const request = pool.request();
    const where: string[] = [];

    if (type) {
      request.input('type', sql.VarChar(10), type);
      where.push('stock_type = @type');
    }
    if (warehouseId) {
      request.input('warehouse_id', sql.UniqueIdentifier, warehouseId);
      where.push('warehouse_id = @warehouse_id');
    }
    if (belowMin) {
      where.push('below_minimum = 1');
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const result = await request.query(`
      SELECT *
      FROM garment.v_stock_summary
      ${whereSql}
      ORDER BY below_minimum DESC, stock_type ASC, warehouse_name ASC, item_ref_code ASC;
    `);

    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 4. Mutasi Stok (sp_record_stock_movement)
// ---------------------------------------------------------------------------
router.get('/stock-movements', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;

    const pool = await getPool('smbd');
    const countRes = await pool.request().query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM garment.stock_movements;`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    const dataRes = await pool
      .request()
      .input('offset', sql.Int, offset)
      .input('per_page', sql.Int, perPage)
      .query(`
        SELECT
          sm.id,
          sm.movement_date,
          sm.movement_type,
          CASE
            WHEN sm.material_id IS NOT NULL THEN CONCAT(rm.material_code, N' — ', rm.material_name)
            ELSE CONCAT(v.sku, N' — ', i.item_name)
          END AS item_label,
          sm.batch_no,
          sm.qty,
          rf.rack_code AS from_rack,
          rt.rack_code AS to_rack,
          sm.reference_type,
          sm.reference_no,
          e.full_name AS moved_by_name
        FROM garment.stock_movements sm
        JOIN garment.employees e ON e.id = sm.moved_by
        LEFT JOIN garment.raw_materials rm ON rm.id = sm.material_id
        LEFT JOIN garment.item_variants v ON v.id = sm.variant_id
        LEFT JOIN garment.items i ON i.id = v.item_id
        LEFT JOIN garment.rack_locations rf ON rf.id = sm.from_location_id
        LEFT JOIN garment.rack_locations rt ON rt.id = sm.to_location_id
        ORDER BY sm.movement_date DESC, sm.id DESC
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

const stockMovementSchema = z.object({
  movement_type: z.enum(['MASUK', 'KELUAR', 'PINDAH', 'PENYESUAIAN']),
  from_location_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  to_location_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  material_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  variant_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  batch_no: z.preprocess((v) => (v === '' ? null : v), z.string().max(30).nullable().optional()),
  qty: z.coerce.number().positive('Jumlah harus lebih dari 0.'),
  reference_type: z.string().trim().min(1).max(20),
  reference_no: z.string().trim().min(1).max(30),
});

router.post('/stock-movements', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = stockMovementSchema.safeParse(req.body ?? {});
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
        .input('movement_type', sql.VarChar(11), d.movement_type)
        .input('from_location_id', sql.UniqueIdentifier, d.from_location_id ?? null)
        .input('to_location_id', sql.UniqueIdentifier, d.to_location_id ?? null)
        .input('material_id', sql.UniqueIdentifier, d.material_id ?? null)
        .input('variant_id', sql.UniqueIdentifier, d.variant_id ?? null)
        .input('batch_no', sql.VarChar(30), d.batch_no ?? null)
        .input('qty', sql.Decimal(12, 2), d.qty)
        .input('reference_type', sql.VarChar(20), d.reference_type)
        .input('reference_no', sql.VarChar(30), d.reference_no)
        .input('employee_id', sql.UniqueIdentifier, actor.employee_id)
        .output('movement_id', sql.UniqueIdentifier)
        .output('result', sql.VarChar(20))
        .execute('garment.sp_record_stock_movement');

      const result = String(spRes.output.result ?? '');
      if (result !== 'SUCCESS') {
        if (result === 'STOK_KURANG') throw gdgError('ERR-GDG-04');
        if (result === 'INVALID' || result === 'BATCH_REQUIRED') throw gdgError('ERR-GDG-05');
        throw smbdError(SMBD_ERROR.RULE_REJECTED, `Gagal mencatat mutasi (${result}).`);
      }

      const movementId = String(spRes.output.movement_id ?? '');
      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.stock_movements',
        resource_id: movementId,
        new_values: {
          movement_type: d.movement_type,
          qty: d.qty,
          reference_type: d.reference_type,
          reference_no: d.reference_no,
        },
        device,
        ip_address,
      });

      return { movement_id: movementId };
    }, 'smbd');

    sendSuccess(res, created, 'Mutasi stok berhasil dicatat.', undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// ---------------------------------------------------------------------------
// 5. Stock Opname (stock_counts)
// ---------------------------------------------------------------------------
router.get('/stock-counts', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const pool = await getPool('smbd');
    const result = await pool.request().query(`
      SELECT TOP 100
        sc.id,
        sc.count_date,
        CONCAT(w.warehouse_name, N' — Rak ', r.rack_code) AS location_label,
        CASE
          WHEN sc.material_id IS NOT NULL THEN CONCAT(rm.material_code, N' — ', rm.material_name)
          ELSE CONCAT(v.sku, N' — ', i.item_name)
        END AS item_label,
        sc.system_stock,
        sc.physical_stock,
        (sc.physical_stock - sc.system_stock) AS difference,
        e.full_name AS counted_by_name
      FROM garment.stock_counts sc
      JOIN garment.rack_locations r ON r.id = sc.location_id
      JOIN garment.warehouses w ON w.id = r.warehouse_id
      JOIN garment.employees e ON e.id = sc.counted_by
      LEFT JOIN garment.raw_materials rm ON rm.id = sc.material_id
      LEFT JOIN garment.item_variants v ON v.id = sc.variant_id
      LEFT JOIN garment.items i ON i.id = v.item_id
      ORDER BY sc.count_date DESC, sc.id DESC;
    `);
    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const stockCountSchema = z.object({
  location_id: z.string().uuid('Lokasi rak wajib dipilih.'),
  material_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  variant_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  count_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal opname berformat YYYY-MM-DD.'),
  physical_stock: z.coerce.number().min(0, 'Stok fisik minimal 0.'),
});

router.post('/stock-counts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = stockCountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    if ((d.material_id && d.variant_id) || (!d.material_id && !d.variant_id)) {
      throw smbdError(SMBD_ERROR.VALIDATION, 'Pilih tepat satu: Bahan Baku atau Varian Produk.');
    }

    const { device, ip_address } = getRequestMeta(req);
    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);

      let systemStock = 0;
      if (d.material_id) {
        const stRes = await new sql.Request(tx)
          .input('location_id', sql.UniqueIdentifier, d.location_id)
          .input('material_id', sql.UniqueIdentifier, d.material_id)
          .query<{ qty: number }>(`
            SELECT ISNULL(SUM(available_qty), 0) AS qty
            FROM garment.material_stocks
            WHERE location_id = @location_id AND material_id = @material_id;
          `);
        systemStock = Number(stRes.recordset[0]?.qty ?? 0);
      } else {
        const stRes = await new sql.Request(tx)
          .input('location_id', sql.UniqueIdentifier, d.location_id)
          .input('variant_id', sql.UniqueIdentifier, d.variant_id)
          .query<{ qty: number }>(`
            SELECT ISNULL(SUM(available_qty), 0) AS qty
            FROM garment.product_stocks
            WHERE location_id = @location_id AND variant_id = @variant_id AND goods_condition = 'BAIK';
          `);
        systemStock = Number(stRes.recordset[0]?.qty ?? 0);
      }

      const insRes = await new sql.Request(tx)
        .input('location_id', sql.UniqueIdentifier, d.location_id)
        .input('material_id', sql.UniqueIdentifier, d.material_id ?? null)
        .input('variant_id', sql.UniqueIdentifier, d.variant_id ?? null)
        .input('counted_by', sql.UniqueIdentifier, actor.employee_id)
        .input('count_date', sql.Date, d.count_date)
        .input('system_stock', sql.Decimal(12, 2), systemStock)
        .input('physical_stock', sql.Decimal(12, 2), d.physical_stock)
        .query(`
          -- OUTPUT wajib INTO karena tabel punya trigger (error 334)
          DECLARE @new TABLE (id UNIQUEIDENTIFIER);
          INSERT INTO garment.stock_counts
            (location_id, material_id, variant_id, counted_by, count_date, system_stock, physical_stock)
          OUTPUT INSERTED.id INTO @new (id)
          VALUES
            (@location_id, @material_id, @variant_id, @counted_by, @count_date, @system_stock, @physical_stock);
          SELECT c.* FROM garment.stock_counts c JOIN @new n ON n.id = c.id;
        `);

      const row = insRes.recordset[0] as Record<string, unknown>;

      // Revisi C8: selisih opname langsung dicatat sebagai mutasi PENYESUAIAN
      // lewat garment.sp_apply_stock_count (memanggil sp_record_stock_movement).
      const adjRes = await new sql.Request(tx)
        .input('stock_count_id', sql.UniqueIdentifier, String(row.id))
        .input('employee_id', sql.UniqueIdentifier, actor.employee_id)
        .output('adjusted_qty', sql.Decimal(12, 2))
        .output('result', sql.VarChar(20))
        .execute('garment.sp_apply_stock_count');
      const adjResult = String(adjRes.output.result ?? '');
      const adjustedQty = Number(adjRes.output.adjusted_qty ?? 0);
      if (adjResult === 'STOK_KURANG') {
        throw smbdError(
          SMBD_ERROR.RULE_REJECTED,
          'Stok sistem di rak ini sebagian sudah dialokasikan, sehingga selisih opname tidak bisa disesuaikan otomatis.',
        );
      }
      if (adjResult !== 'SUCCESS' && adjResult !== 'NO_DIFF') {
        throw smbdError(SMBD_ERROR.RULE_REJECTED, `Penyesuaian stok gagal (${adjResult}).`);
      }

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.stock_counts',
        resource_id: String(row.id ?? ''),
        new_values: {
          system_stock: systemStock,
          physical_stock: d.physical_stock,
          adjusted_qty: adjustedQty,
        },
        device,
        ip_address,
      });

      return { ...row, difference: d.physical_stock - systemStock, adjusted_qty: adjustedQty };
    }, 'smbd');

    const adj = Number((created as { adjusted_qty?: number }).adjusted_qty ?? 0);
    const msg =
      adj === 0
        ? 'Hasil stock opname berhasil dicatat. Tidak ada selisih.'
        : `Hasil stock opname dicatat dan stok disesuaikan ${adj > 0 ? '+' : ''}${adj} (mutasi PENYESUAIAN).`;
    sendSuccess(res, created, msg, undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;
