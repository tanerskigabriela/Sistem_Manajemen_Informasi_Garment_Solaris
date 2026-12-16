import type { Request } from 'express';
import sql from 'mssql';
import { getPool } from '../db/pool';

export interface OptionItem {
  value: string;
  label: string;
}

export type OptionLoader = (req: Request) => Promise<OptionItem[]>;

async function queryOptions(
  sqlText: string,
  bind?: (req: sql.Request) => void,
): Promise<OptionItem[]> {
  const pool = await getPool('smbd');
  const request = pool.request();
  if (bind) bind(request);
  const res = await request.query<OptionItem>(sqlText);
  return res.recordset;
}

export const optionsA: Record<string, OptionLoader> = {
  factories: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(factory_name, N' — ', city) AS label
      FROM garment.factories
      ORDER BY factory_name;
    `),

  divisions: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             division_name AS label
      FROM garment.divisions
      ORDER BY division_name;
    `),

  positions: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(position_name, N' (Lv. ', position_level, N')') AS label
      FROM garment.positions
      ORDER BY position_level, position_name;
    `),

  shifts: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(shift_name, N' (', CONVERT(VARCHAR(5), start_time, 108), N'-', CONVERT(VARCHAR(5), end_time, 108), N')') AS label
      FROM garment.shifts
      ORDER BY shift_name;
    `),

  employees: () =>
    queryOptions(`
      SELECT CAST(e.id AS VARCHAR(36)) AS value,
             CONCAT(e.full_name, N' — ', p.position_name, CASE WHEN e.is_active = 0 THEN N' [Nonaktif]' ELSE N'' END) AS label
      FROM garment.employees e
      JOIN garment.positions p ON p.id = e.position_id
      ORDER BY e.is_active DESC, e.full_name;
    `),

  'employees-intern': () =>
    queryOptions(`
      SELECT CAST(e.id AS VARCHAR(36)) AS value,
             CONCAT(e.full_name, N' (', e.nik, N')') AS label
      FROM garment.employees e
      WHERE e.employee_type = 'MAGANG'
      ORDER BY e.full_name;
    `),

  accounts: () =>
    queryOptions(`
      SELECT account_code AS value,
             CONCAT(account_code, N' — ', account_name, N' (', account_type, N')') AS label
      FROM garment.accounts
      ORDER BY account_code;
    `),

  'bank-accounts': () =>
    queryOptions(`
      SELECT CAST(b.id AS VARCHAR(36)) AS value,
             CONCAT(b.bank_name, N' ', b.account_no, N' (', b.currency, N')') AS label
      FROM garment.company_bank_accounts b
      ORDER BY b.bank_name, b.account_no;
    `),

  warehouses: () =>
    queryOptions(`
      SELECT CAST(w.id AS VARCHAR(36)) AS value,
             CONCAT(w.warehouse_name, N' (', w.warehouse_type, N')') AS label
      FROM garment.warehouses w
      ORDER BY w.warehouse_name;
    `),

  'rack-locations': (req: Request) => {
    const warehouseId =
      typeof req.query.warehouse_id === 'string' && req.query.warehouse_id.trim()
        ? req.query.warehouse_id.trim()
        : null;
    if (warehouseId) {
      return queryOptions(
        `
        SELECT CAST(r.id AS VARCHAR(36)) AS value,
               CONCAT(w.warehouse_name, N' — Rak ', r.rack_code) AS label
        FROM garment.rack_locations r
        JOIN garment.warehouses w ON w.id = r.warehouse_id
        WHERE r.warehouse_id = @warehouse_id
        ORDER BY r.rack_code;
        `,
        (r) => r.input('warehouse_id', sql.UniqueIdentifier, warehouseId),
      );
    }
    return queryOptions(`
      SELECT CAST(r.id AS VARCHAR(36)) AS value,
             CONCAT(w.warehouse_name, N' — Rak ', r.rack_code) AS label
      FROM garment.rack_locations r
      JOIN garment.warehouses w ON w.id = r.warehouse_id
      ORDER BY w.warehouse_name, r.rack_code;
    `);
  },
};
