import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { getPool } from '../db/pool';
import { sendSuccess } from '../utils/response';
import { createCrudRouter } from './crud';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = Router();

// 1. Lini Produksi
router.use(
  createCrudRouter({
    path: 'production-lines',
    table: 'garment.production_lines',
    resourceType: 'garment.production_lines',
    pk: ['id'],
    columns: [
      { name: 'line_name', label: 'Nama Lini', type: 'string', required: true, max: 50 },
      { name: 'supervisor_id', label: 'Supervisor', type: 'uuid', required: true, options: 'employees' },
      { name: 'capacity_pcs_per_day', label: 'Kapasitas (pcs/hari)', type: 'int', required: true, min: 1 },
      { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
    ],
    listSql: `
      SELECT pl.*, e.full_name AS supervisor_name
      FROM garment.production_lines pl
      JOIN garment.employees e ON e.id = pl.supervisor_id
    `,
    searchColumns: ['line_name', 'supervisor_name'],
    orderBy: 'line_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 2. Standar QC
router.use(
  createCrudRouter({
    path: 'qc-standards',
    table: 'garment.qc_standards',
    resourceType: 'garment.qc_standards',
    pk: ['id'],
    columns: [
      { name: 'type_code', label: 'Jenis Produk', type: 'string', options: 'product-types' },
      { name: 'parameter_name', label: 'Parameter QC', type: 'string', required: true, max: 100 },
      { name: 'tolerance_value', label: 'Nilai Toleransi', type: 'string', required: true, max: 50 },
      { name: 'sampling_reference', label: 'Acuan Sampling', type: 'string', required: true, max: 30 },
    ],
    listSql: `
      SELECT qs.*, ISNULL(pt.type_name, N'Semua Jenis') AS type_label
      FROM garment.qc_standards qs
      LEFT JOIN garment.product_types pt ON pt.type_code = qs.type_code
    `,
    searchColumns: ['parameter_name', 'tolerance_value', 'sampling_reference', 'type_label'],
    filters: ['type_code'],
    orderBy: 'type_code ASC, parameter_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 3. Jenis Cacat
router.use(
  createCrudRouter({
    path: 'defect-types',
    table: 'garment.defect_types',
    resourceType: 'garment.defect_types',
    pk: ['id'],
    columns: [
      { name: 'defect_name', label: 'Nama Cacat', type: 'string', required: true, max: 60 },
      { name: 'level', label: 'Tingkat', type: 'string', required: true, enum: ['MINOR', 'MAYOR', 'KRITIS'] },
    ],
    searchColumns: ['defect_name', 'level'],
    filters: ['level'],
    orderBy: 'level ASC, defect_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 4. Bahan Baku
router.use(
  createCrudRouter({
    path: 'raw-materials',
    table: 'garment.raw_materials',
    resourceType: 'garment.raw_materials',
    pk: ['id'],
    columns: [
      { name: 'material_code', label: 'Kode Bahan', type: 'string', required: true, max: 20, readOnlyOnEdit: true },
      { name: 'category_id', label: 'Kategori', type: 'uuid', required: true, options: 'material-categories' },
      { name: 'material_name', label: 'Nama Bahan', type: 'string', required: true, max: 100 },
      { name: 'specification', label: 'Spesifikasi', type: 'string', max: 200 },
      { name: 'color', label: 'Warna', type: 'string', max: 50 },
      { name: 'unit', label: 'Satuan', type: 'string', required: true, max: 20 },
      { name: 'hs_code', label: 'HS Code', type: 'string', max: 12, hideInList: true },
      { name: 'minimum_stock', label: 'Stok Minimum', type: 'decimal', required: true, min: 0 },
    ],
    listSql: `
      SELECT rm.*, mc.category_name
      FROM garment.raw_materials rm
      JOIN garment.material_categories mc ON mc.id = rm.category_id
    `,
    searchColumns: ['material_code', 'material_name', 'category_name', 'color'],
    filters: ['category_id'],
    orderBy: 'material_code ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 4b. Harga Penawaran Supplier (revisi C1): sumber harga satuan PO (C2)
//     dan minimum pesan untuk saran jumlah PO (C4).
router.use(
  createCrudRouter({
    path: 'supplier-materials',
    table: 'garment.supplier_materials',
    resourceType: 'garment.supplier_materials',
    pk: ['supplier_id', 'material_id'],
    columns: [
      { name: 'supplier_id', label: 'Supplier', type: 'uuid', required: true, options: 'suppliers', readOnlyOnEdit: true },
      { name: 'material_id', label: 'Bahan Baku', type: 'uuid', required: true, options: 'raw-materials', readOnlyOnEdit: true },
      { name: 'origin_country', label: 'Negara Asal', type: 'string', required: true, max: 2, options: 'countries' },
      { name: 'offer_price', label: 'Harga Penawaran', type: 'decimal', required: true, min: 0.01 },
      { name: 'currency', label: 'Mata Uang', type: 'string', required: true, enum: ['IDR', 'USD', 'CNY', 'EUR', 'JPY', 'KRW', 'SGD'] },
      { name: 'lead_time_days', label: 'Lead Time (Hari)', type: 'int', required: true, min: 0 },
      { name: 'minimum_order', label: 'Minimum Pesan', type: 'decimal', required: true, min: 0 },
      { name: 'is_main_supplier', label: 'Supplier Utama', type: 'bit' },
    ],
    listSql: `
      SELECT sm.*,
             s.supplier_name,
             CONCAT(rm.material_code, N' — ', rm.material_name, N' (', rm.unit, N')') AS material_label,
             rm.material_code,
             rm.unit,
             CONCAT(sm.origin_country, N' — ', c.country_name) AS country_label
      FROM garment.supplier_materials sm
      JOIN garment.suppliers s      ON s.id = sm.supplier_id
      JOIN garment.raw_materials rm ON rm.id = sm.material_id
      JOIN garment.countries c      ON c.country_code = sm.origin_country
    `,
    searchColumns: ['supplier_name', 'material_label', 'country_label'],
    filters: ['supplier_id', 'material_id'],
    orderBy: 'supplier_name ASC, material_code ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 5. Kategori Bahan (tidak boleh hapus)
router.use(
  createCrudRouter({
    path: 'material-categories',
    table: 'garment.material_categories',
    resourceType: 'garment.material_categories',
    pk: ['id'],
    columns: [
      { name: 'category_name', label: 'Nama Kategori', type: 'string', required: true, max: 50 },
    ],
    searchColumns: ['category_name'],
    orderBy: 'category_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 6. BOM — GET /smbd/bom/requirement (didaftarkan SEBELUM createCrudRouter)
router.get('/bom/requirement', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orderDetailId =
      typeof req.query.order_detail_id === 'string' ? req.query.order_detail_id.trim() : '';
    if (!orderDetailId) {
      throw smbdError(SMBD_ERROR.VALIDATION, 'Parameter order_detail_id wajib diisi.', [
        { field: 'order_detail_id', message: 'Style order wajib dipilih.' },
      ]);
    }
    if (!UUID_RE.test(orderDetailId)) {
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, [
        { field: 'order_detail_id', message: 'Style order harus berupa UUID yang valid.' },
      ]);
    }
    const pool = await getPool('smbd');
    const result = await pool
      .request()
      .input('order_detail_id', sql.UniqueIdentifier, orderDetailId)
      .query(`SELECT * FROM garment.fn_material_requirement(@order_detail_id) ORDER BY material_code;`);

    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

router.use(
  createCrudRouter({
    path: 'bom',
    table: 'garment.bom',
    resourceType: 'garment.bom',
    pk: ['item_id', 'material_id'],
    columns: [
      { name: 'item_id', label: 'Barang (Item)', type: 'uuid', required: true, options: 'items', readOnlyOnEdit: true },
      { name: 'material_id', label: 'Bahan Baku', type: 'uuid', required: true, options: 'raw-materials', readOnlyOnEdit: true },
      { name: 'qty_per_pcs', label: 'Qty / Pcs', type: 'decimal', required: true, min: 0.0001 },
      { name: 'unit', label: 'Satuan', type: 'string', required: true, max: 20 },
      { name: 'waste_tolerance_pct', label: 'Toleransi Waste (%)', type: 'decimal', required: true, min: 0, max: 100 },
    ],
    listSql: `
      SELECT b.*,
             CONCAT(i.item_code, N' — ', i.item_name) AS item_label,
             CONCAT(rm.material_code, N' — ', rm.material_name) AS material_label
      FROM garment.bom b
      JOIN garment.items i ON i.id = b.item_id
      JOIN garment.raw_materials rm ON rm.id = b.material_id
    `,
    searchColumns: ['item_label', 'material_label'],
    filters: ['item_id'],
    orderBy: 'item_label ASC, material_label ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

export default router;
