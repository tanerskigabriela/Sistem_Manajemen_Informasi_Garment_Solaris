import type { Request } from 'express';
import sql from 'mssql';
import { getPool } from '../db/pool';
import type { OptionItem, OptionLoader } from './options.a';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export const optionsC: Record<string, OptionLoader> = {
  suppliers: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(supplier_name, N' (', supplier_type, N', ', currency, N')') AS label
      FROM garment.suppliers
      WHERE is_active = 1
      ORDER BY supplier_name;
    `),

  'material-categories': () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             category_name AS label
      FROM garment.material_categories
      ORDER BY category_name;
    `),

  'raw-materials': () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(material_code, N' — ', material_name, N' (', unit, N')') AS label
      FROM garment.raw_materials
      ORDER BY material_code;
    `),

  items: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(item_code, N' — ', item_name) AS label
      FROM garment.items
      ORDER BY item_code;
    `),

  'item-variants': () =>
    queryOptions(`
      SELECT CAST(v.id AS VARCHAR(36)) AS value,
             CONCAT(v.sku, N' — ', i.item_name, N' ', v.color, N' (', v.size, N')') AS label
      FROM garment.item_variants v
      JOIN garment.items i ON i.id = v.item_id
      ORDER BY v.sku;
    `),

  'production-lines': () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(line_name, N' (Kap. ', capacity_pcs_per_day, N' pcs/hari)') AS label
      FROM garment.production_lines
      ORDER BY line_name;
    `),

  'purchase-orders-approved': () =>
    queryOptions(`
      SELECT CAST(po.id AS VARCHAR(36)) AS value,
             CONCAT(po.po_no, N' — ', s.supplier_name, N' [', po.status, N']') AS label
      FROM garment.purchase_orders po
      JOIN garment.suppliers s ON s.id = po.supplier_id
      WHERE po.status IN ('DISETUJUI', 'DITERIMA_SEBAGIAN')
      ORDER BY po.po_date DESC, po.po_no DESC;
    `),

  'po-items': (req: Request) => {
    const poId =
      typeof req.query.po_id === 'string' && req.query.po_id.trim()
        ? req.query.po_id.trim()
        : null;
    if (!poId || !UUID_RE.test(poId)) return Promise.resolve([]);
    return queryOptions(
      `
      SELECT CAST(poi.id AS VARCHAR(36)) AS value,
             CONCAT(
               rm.material_code, N' — ', rm.material_name,
               N' (Pesan: ', poi.ordered_qty, N' ', rm.unit, N')'
             ) AS label
      FROM garment.purchase_order_items poi
      JOIN garment.raw_materials rm ON rm.id = poi.material_id
      WHERE poi.po_id = @po_id
      ORDER BY rm.material_code;
      `,
      (r) => r.input('po_id', sql.UniqueIdentifier, poId),
    );
  },

  equipment: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(equipment_name, N' — ', brand, N' [', serial_no, N']') AS label
      FROM garment.equipment
      ORDER BY equipment_name;
    `),

  facilities: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(facility_name, N' (', facility_type, N')') AS label
      FROM garment.facilities
      ORDER BY facility_name;
    `),

  'order-details': () =>
    queryOptions(`
      SELECT CAST(d.id AS VARCHAR(36)) AS value,
             CONCAT(o.order_code, N' — ', i.item_code, N' ', i.item_name, N' (', d.color, N')') AS label
      FROM garment.order_details d
      JOIN garment.orders o ON o.id = d.order_id
      JOIN garment.items i ON i.id = d.item_id
      ORDER BY o.order_date DESC, o.order_code DESC;
    `),

  // Revisi C4: order yang masih butuh bahan (sumber saran jumlah PO)
  'orders-for-po': () =>
    queryOptions(`
      SELECT CAST(o.id AS VARCHAR(36)) AS value,
             CONCAT(o.order_code, N' — ', b.buyer_name, N' [', o.status, N']') AS label
      FROM garment.orders o
      JOIN garment.buyers b ON b.id = o.buyer_id
      WHERE o.status IN ('DISETUJUI', 'DALAM_PRODUKSI')
      ORDER BY o.order_date DESC, o.order_code DESC;
    `),

  countries: () =>
    queryOptions(`
      SELECT country_code AS value,
             CONCAT(country_code, N' — ', country_name) AS label
      FROM garment.countries
      ORDER BY country_name;
    `),
};
