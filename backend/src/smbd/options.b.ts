import type { Request } from 'express';
import sql from 'mssql';
import { getPool } from '../db/pool';
import type { OptionItem, OptionLoader } from './options.a';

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

export const optionsB: Record<string, OptionLoader> = {
  'order-levels': () =>
    queryOptions(`
      SELECT level_code AS value,
             CONCAT(level_code, N' — ', level_name) AS label
      FROM garment.order_levels
      ORDER BY level_code;
    `),

  expeditions: () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(expedition_name, N' (', partner_type, N', ', coverage, N')') AS label
      FROM garment.expeditions
      WHERE is_active = 1
      ORDER BY expedition_name;
    `),

  'orders-billable': () =>
    queryOptions(`
      SELECT CAST(o.id AS VARCHAR(36)) AS value,
             CONCAT(o.order_code, N' — ', b.buyer_name, N' [', o.level_code, N', ', o.status, N']') AS label
      FROM garment.orders o
      JOIN garment.buyers b ON b.id = o.buyer_id
      WHERE o.status IN ('DISETUJUI', 'DALAM_PRODUKSI', 'SELESAI')
      ORDER BY o.order_date DESC, o.order_code DESC;
    `),

  'cancellations-approved': () =>
    queryOptions(`
      SELECT CAST(c.id AS VARCHAR(36)) AS value,
             CONCAT(o.order_code, N' — ', b.buyer_name, N' (Denda: ', FORMAT(c.penalty_amount, 'N0'), N', Refund: ', FORMAT(c.refund_amount, 'N0'), N')') AS label
      FROM garment.order_cancellations c
      JOIN garment.orders o ON o.id = c.order_id
      JOIN garment.buyers b ON b.id = o.buyer_id
      WHERE c.status = 'DISETUJUI'
      ORDER BY c.approved_date DESC;
    `),

  shipments: (req: Request) => {
    const orderId =
      typeof req.query.order_id === 'string' && req.query.order_id.trim()
        ? req.query.order_id.trim()
        : null;
    // order_id yang bukan UUID dianggap tidak punya surat jalan (bukan error 500).
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (orderId && !UUID_RE.test(orderId)) {
      return Promise.resolve([]);
    }
    if (orderId) {
      return queryOptions(
        `
        SELECT CAST(s.id AS VARCHAR(36)) AS value,
               CONCAT(s.delivery_note_no, N' (', CONVERT(VARCHAR(10), s.ship_date, 23), N')') AS label
        FROM garment.shipments s
        WHERE s.order_id = @order_id
        ORDER BY s.ship_date DESC;
        `,
        (r) => r.input('order_id', sql.UniqueIdentifier, orderId),
      );
    }
    return queryOptions(`
      SELECT CAST(s.id AS VARCHAR(36)) AS value,
             CONCAT(s.delivery_note_no, N' — ', o.order_code) AS label
      FROM garment.shipments s
      JOIN garment.orders o ON o.id = s.order_id
      ORDER BY s.ship_date DESC;
    `);
  },

  'invoices-open': () =>
    queryOptions(`
      SELECT CAST(i.id AS VARCHAR(36)) AS value,
             CONCAT(
               i.invoice_no, N' — ', o.order_code, N' (', b.buyer_name,
               N', Sisa: ', i.currency, N' ',
               FORMAT(
                 (i.subtotal - i.discount + i.vat_amount) -
                 ISNULL((SELECT SUM(p.amount) FROM garment.payments p WHERE p.invoice_id = i.id AND p.status IN ('BERHASIL','PENDING')), 0),
                 'N2'
               ), N')'
             ) AS label
      FROM garment.sales_invoices i
      JOIN garment.orders o ON o.id = i.order_id
      JOIN garment.buyers b ON b.id = o.buyer_id
      WHERE i.status = 'BELUM_LUNAS'
      ORDER BY i.due_date ASC, i.invoice_no DESC;
    `),

  'bills-open': () =>
    queryOptions(`
      SELECT CAST(sb.id AS VARCHAR(36)) AS value,
             CONCAT(
               sb.supplier_invoice_no, N' — ', po.po_no, N' (', s.supplier_name,
               N', Sisa: ', sb.currency, N' ',
               FORMAT(
                 sb.total -
                 ISNULL((SELECT SUM(p.amount) FROM garment.payments p WHERE p.bill_id = sb.id AND p.status IN ('BERHASIL','PENDING')), 0),
                 'N2'
               ), N')'
             ) AS label
      FROM garment.supplier_bills sb
      JOIN garment.purchase_orders po ON po.id = sb.po_id
      JOIN garment.suppliers s ON s.id = po.supplier_id
      WHERE sb.status = 'BELUM_LUNAS'
      ORDER BY sb.due_date ASC;
    `),

  'tax-types': () =>
    queryOptions(`
      SELECT CAST(id AS VARCHAR(36)) AS value,
             CONCAT(tax_name, N' (', rate_pct, N'%)') AS label
      FROM garment.tax_types
      ORDER BY tax_name, valid_from DESC;
    `),

  'product-types': () =>
    queryOptions(`
      SELECT type_code AS value,
             CONCAT(type_code, N' — ', type_name) AS label
      FROM garment.product_types
      ORDER BY type_code;
    `),

  stages: () =>
    queryOptions(`
      SELECT stage_code AS value,
             CONCAT(CAST([sequence] AS VARCHAR(2)), N'. ', stage_name, N' (', stage_code, N')') AS label
      FROM garment.production_stages
      ORDER BY [sequence];
    `),
};
