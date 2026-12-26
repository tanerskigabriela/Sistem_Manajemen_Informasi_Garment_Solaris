import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { getPool } from '../db/pool';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const router = Router();

const TABLE_GROUPS: Array<{ group: string; tables: string[] }> = [
  {
    group: 'Organisasi & SDM',
    tables: [
      'factories',
      'countries',
      'production_stages',
      'divisions',
      'positions',
      'shifts',
      'employees',
      'employment_contracts',
      'skills',
      'employee_skills',
      'interns',
      'attendances',
      'warehouses',
      'rack_locations',
    ],
  },
  {
    group: 'Order & Pengiriman',
    tables: [
      'buyers',
      'order_levels',
      'order_level_payment_methods',
      'product_types',
      'items',
      'item_variants',
      'orders',
      'order_status_history',
      'order_details',
      'order_detail_sizes',
      'cancellation_policies',
      'order_cancellations',
      'expeditions',
      'expedition_transport_modes',
      'vehicles',
      'routes',
      'shipments',
      'shipment_items',
      'export_documents',
      'shipment_trackings',
    ],
  },
  {
    group: 'Produksi, Supply Chain, Stok & Aset',
    tables: [
      'production_lines',
      'suppliers',
      'material_categories',
      'raw_materials',
      'supplier_materials',
      'defect_types',
      'material_stocks',
      'facilities',
      'equipment',
      'maintenances',
      'bom',
      'qc_standards',
      'spk',
      'spk_sizes',
      'production_progress',
      'order_materials',
      'material_usages',
      'purchase_orders',
      'purchase_order_items',
      'material_receipts',
      'material_receipt_items',
      'import_documents',
      'qc_results',
      'qc_defects',
      'product_stocks',
      'stock_movements',
      'stock_counts',
    ],
  },
  {
    group: 'Akuntansi',
    tables: [
      'accounts',
      'company_bank_accounts',
      'journals',
      'journal_lines',
      'payrolls',
      'payroll_settings',
      'pph21_rates',
    ],
  },
  {
    group: 'Penjualan & Pajak',
    tables: [
      'tax_types',
      'taxes',
      'sales_invoices',
      'supplier_bills',
      'payments',
    ],
  },
];

const MASK_LAST4_COLUMNS = new Set([
  'nik',
  'npwp',
  'bpjs_health_no',
  'bpjs_employment_no',
  'account_no',
]);

const PAYROLL_PROTECTED_COLUMNS = new Set([
  'base_salary',
  'position_allowance',
  'meal_allowance',
  'transport_allowance',
  'overtime_pay',
  'bpjs_jht_deduction',
  'bpjs_jp_deduction',
  'bpjs_health_deduction',
  'bpjs_deduction',
  'pph21_deduction',
  'other_deduction',
]);

const TEXT_TYPES = new Set([
  'char',
  'nchar',
  'varchar',
  'nvarchar',
  'text',
  'ntext',
]);

function maskLast4(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  const s = String(val).trim();
  if (!s) return s;
  if (s.length <= 4) return '****';
  return `****${s.slice(-4)}`;
}

function sanitizeRow(
  tableName: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const isPayrolls = tableName.toLowerCase() === 'payrolls';
  for (const [k, v] of Object.entries(row)) {
    const lk = k.toLowerCase();
    if (isPayrolls && PAYROLL_PROTECTED_COLUMNS.has(lk)) {
      out[k] = '[TERLINDUNGI]';
    } else if (MASK_LAST4_COLUMNS.has(lk)) {
      out[k] = maskLast4(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

// GET /smbd/tables
router.get('/tables', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const pool = await getPool('smbd');
    const objRes = await pool.request().query<{
      name: string;
      kind: 'TABLE' | 'VIEW';
      row_count: number | null;
    }>(`
      SELECT
        t.TABLE_NAME AS name,
        CASE WHEN t.TABLE_TYPE = 'BASE TABLE' THEN 'TABLE' ELSE 'VIEW' END AS kind,
        CASE
          WHEN t.TABLE_TYPE = 'BASE TABLE' THEN (
            SELECT SUM(p.rows)
            FROM sys.partitions p
            JOIN sys.objects o ON o.object_id = p.object_id
            JOIN sys.schemas s ON s.schema_id = o.schema_id
            WHERE s.name = 'garment'
              AND o.name = t.TABLE_NAME
              AND p.index_id IN (0, 1)
          )
          ELSE NULL
        END AS row_count
      FROM INFORMATION_SCHEMA.TABLES t
      WHERE t.TABLE_SCHEMA = 'garment'
      ORDER BY t.TABLE_TYPE, t.TABLE_NAME;
    `);

    const byName = new Map(objRes.recordset.map((r) => [r.name, r]));
    const used = new Set<string>();
    const groups: Array<{
      group: string;
      items: Array<{ name: string; kind: 'TABLE' | 'VIEW'; row_count: number | null }>;
    }> = [];

    for (const def of TABLE_GROUPS) {
      const items: Array<{ name: string; kind: 'TABLE' | 'VIEW'; row_count: number | null }> = [];
      for (const tbl of def.tables) {
        const found = byName.get(tbl);
        if (found && found.kind === 'TABLE') {
          items.push(found);
          used.add(tbl);
        }
      }
      if (items.length > 0) {
        groups.push({ group: def.group, items });
      }
    }

    const otherTables = objRes.recordset.filter(
      (r) => r.kind === 'TABLE' && !used.has(r.name),
    );
    if (otherTables.length > 0) {
      groups.push({ group: 'Lainnya', items: otherTables });
    }

    const views = objRes.recordset.filter((r) => r.kind === 'VIEW');
    if (views.length > 0) {
      groups.push({ group: 'View', items: views });
    }

    sendSuccess(res, groups);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// GET /smbd/tables/:name
router.get('/tables/:name', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawName = String(req.params.name ?? '').trim();
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const pool = await getPool('smbd');

    // Validasi terhadap INFORMATION_SCHEMA schema garment (schema app tidak pernah muncul)
    const checkRes = await pool
      .request()
      .input('name', sql.NVarChar(128), rawName)
      .query<{ TABLE_NAME: string; TABLE_TYPE: string }>(`
        SELECT TABLE_NAME, TABLE_TYPE
        FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = 'garment' AND TABLE_NAME = @name;
      `);

    const obj = checkRes.recordset[0];
    if (!obj) {
      throw smbdError(SMBD_ERROR.NOT_FOUND, `Tabel atau view "${rawName}" tidak ditemukan.`);
    }

    const tableName = obj.TABLE_NAME;
    const colsRes = await pool
      .request()
      .input('name', sql.NVarChar(128), tableName)
      .query<{ name: string; type: string }>(`
        SELECT COLUMN_NAME AS name, DATA_TYPE AS type
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'garment' AND TABLE_NAME = @name
        ORDER BY ORDINAL_POSITION;
      `);

    const columns = colsRes.recordset;
    const escapedTable = `[garment].[${tableName.replace(/\]/g, ']]')}]`;

    const searchableCols = columns.filter(
      (c) =>
        TEXT_TYPES.has(c.type.toLowerCase()) &&
        !MASK_LAST4_COLUMNS.has(c.name.toLowerCase()),
    );

    const whereSql =
      q && searchableCols.length > 0
        ? `WHERE (${searchableCols
            .map((c) => `[${c.name.replace(/\]/g, ']]')}] LIKE @q`)
            .join(' OR ')})`
        : '';

    const countReq = pool.request();
    const dataReq = pool.request();
    if (whereSql) {
      countReq.input('q', sql.NVarChar(200), `%${q}%`);
      dataReq.input('q', sql.NVarChar(200), `%${q}%`);
    }

    const countRes = await countReq.query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM ${escapedTable} ${whereSql};`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query<Record<string, unknown>>(`
      SELECT *
      FROM ${escapedTable}
      ${whereSql}
      ORDER BY (SELECT NULL)
      OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY;
    `);

    const rows = dataRes.recordset.map((r) => sanitizeRow(tableName, r));
    const meta: PaginationMeta = {
      current_page: page,
      per_page: perPage,
      total,
      last_page: Math.max(1, Math.ceil(total / perPage)),
    };

    sendSuccess(
      res,
      {
        name: tableName,
        kind: obj.TABLE_TYPE === 'BASE TABLE' ? 'TABLE' : 'VIEW',
        columns,
        rows,
      },
      undefined,
      meta,
    );
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;
