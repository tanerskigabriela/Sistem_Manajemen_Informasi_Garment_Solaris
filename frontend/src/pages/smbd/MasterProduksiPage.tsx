import { useState } from 'react';
import { Alert, Button, Select } from '../../components/ui';
import { parseApiError } from '../../lib/http';
import { smbdGet, useOptions, type CrudConfig } from './smbdApi';
import { SmbdCrudTab } from './SmbdCrudTab';
import { SmbdTabsPage } from './SmbdTabsPage';

const productionLinesConfig: CrudConfig = {
  path: 'production-lines',
  title: 'Lini Produksi',
  pk: ['id'],
  columns: [
    { name: 'line_name', label: 'Nama Lini', type: 'string', required: true, max: 50 },
    { name: 'supervisor_id', label: 'Supervisor', type: 'uuid', required: true, options: 'employees', displayField: 'supervisor_name' },
    { name: 'capacity_pcs_per_day', label: 'Kapasitas (pcs/hari)', type: 'int', required: true, min: 1 },
    { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const qcStandardsConfig: CrudConfig = {
  path: 'qc-standards',
  title: 'Standar QC',
  pk: ['id'],
  columns: [
    { name: 'type_code', label: 'Jenis Produk', type: 'string', options: 'product-types', displayField: 'type_label' },
    { name: 'parameter_name', label: 'Parameter QC', type: 'string', required: true, max: 100 },
    { name: 'tolerance_value', label: 'Nilai Toleransi', type: 'string', required: true, max: 50 },
    { name: 'sampling_reference', label: 'Acuan Sampling', type: 'string', required: true, max: 30 },
  ],
  filters: ['type_code'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const defectTypesConfig: CrudConfig = {
  path: 'defect-types',
  title: 'Jenis Cacat',
  pk: ['id'],
  columns: [
    { name: 'defect_name', label: 'Nama Cacat', type: 'string', required: true, max: 60 },
    { name: 'level', label: 'Tingkat', type: 'string', required: true, enum: ['MINOR', 'MAYOR', 'KRITIS'] },
  ],
  filters: ['level'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const rawMaterialsConfig: CrudConfig = {
  path: 'raw-materials',
  title: 'Bahan Baku',
  pk: ['id'],
  columns: [
    { name: 'material_code', label: 'Kode Bahan', type: 'string', required: true, max: 20, readOnlyOnEdit: true },
    { name: 'category_id', label: 'Kategori', type: 'uuid', required: true, options: 'material-categories', displayField: 'category_name' },
    { name: 'material_name', label: 'Nama Bahan', type: 'string', required: true, max: 100 },
    { name: 'specification', label: 'Spesifikasi', type: 'string', max: 200 },
    { name: 'color', label: 'Warna', type: 'string', max: 50 },
    { name: 'unit', label: 'Satuan', type: 'string', required: true, max: 20 },
    { name: 'hs_code', label: 'HS Code', type: 'string', max: 12, hideInList: true },
    { name: 'minimum_stock', label: 'Stok Minimum', type: 'decimal', required: true, min: 0 },
  ],
  filters: ['category_id'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

// Revisi C1: harga penawaran supplier = sumber harga satuan PO (C2)
// dan minimum pesan untuk saran jumlah PO (C4).
const supplierMaterialsConfig: CrudConfig = {
  path: 'supplier-materials',
  title: 'Harga Penawaran Supplier',
  pk: ['supplier_id', 'material_id'],
  columns: [
    { name: 'supplier_id', label: 'Supplier', type: 'uuid', required: true, options: 'suppliers', readOnlyOnEdit: true, displayField: 'supplier_name' },
    { name: 'material_id', label: 'Bahan Baku', type: 'uuid', required: true, options: 'raw-materials', readOnlyOnEdit: true, displayField: 'material_label' },
    { name: 'origin_country', label: 'Negara Asal', type: 'string', required: true, max: 2, options: 'countries', displayField: 'country_label' },
    { name: 'offer_price', label: 'Harga Penawaran', type: 'decimal', required: true, min: 0.01 },
    { name: 'currency', label: 'Mata Uang', type: 'string', required: true, enum: ['IDR', 'USD', 'CNY', 'EUR', 'JPY', 'KRW', 'SGD'] },
    { name: 'lead_time_days', label: 'Lead Time (Hari)', type: 'int', required: true, min: 0 },
    { name: 'minimum_order', label: 'Minimum Pesan', type: 'decimal', required: true, min: 0 },
    { name: 'is_main_supplier', label: 'Supplier Utama', type: 'bit' },
  ],
  filters: ['supplier_id', 'material_id'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const materialCategoriesConfig: CrudConfig = {
  path: 'material-categories',
  title: 'Kategori Bahan',
  pk: ['id'],
  columns: [
    { name: 'category_name', label: 'Nama Kategori', type: 'string', required: true, max: 50 },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

const bomConfig: CrudConfig = {
  path: 'bom',
  title: 'Bill of Materials (BOM)',
  pk: ['item_id', 'material_id'],
  columns: [
    { name: 'item_id', label: 'Barang (Item)', type: 'uuid', required: true, options: 'items', readOnlyOnEdit: true, displayField: 'item_label' },
    { name: 'material_id', label: 'Bahan Baku', type: 'uuid', required: true, options: 'raw-materials', readOnlyOnEdit: true, displayField: 'material_label' },
    { name: 'qty_per_pcs', label: 'Qty / Pcs', type: 'decimal', required: true, min: 0.0001 },
    { name: 'unit', label: 'Satuan', type: 'string', required: true, max: 20 },
    { name: 'waste_tolerance_pct', label: 'Waste (%)', type: 'decimal', required: true, min: 0, max: 100 },
  ],
  filters: ['item_id'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

interface BomReqRow {
  material_id: string;
  material_code: string;
  material_name: string;
  unit: string;
  qty_per_pcs: number;
  waste_tolerance_pct: number;
  order_qty: number;
  required_qty: number;
  recorded_qty: number;
  shortage_qty: number;
}

function BomRequirementCalculator() {
  const { options } = useOptions('order-details');
  const [orderDetailId, setOrderDetailId] = useState('');
  const [rows, setRows] = useState<BomReqRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCalculate = async () => {
    if (!orderDetailId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await smbdGet<BomReqRow[]>('/bom/requirement', {
        order_detail_id: orderDetailId,
      });
      setRows(res.data ?? []);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-xs font-bold uppercase text-ink-muted">
        Hitung Kebutuhan Bahan (garment.fn_material_requirement)
      </div>
      <div className="flex flex-wrap items-end gap-2.5">
        <Select
          label="Pilih Style Order"
          value={orderDetailId}
          onChange={(e) => setOrderDetailId(e.target.value)}
          placeholder="-- Pilih Style Order --"
          options={options}
          containerClassName="min-w-[300px]"
        />
        <Button
          variant="primary"
          disabled={!orderDetailId}
          loading={loading}
          onClick={() => void handleCalculate()}
        >
          Hitung Kebutuhan
        </Button>
      </div>
      {error && <Alert variant="danger" message={error} />}
      {rows && (
        <div className="overflow-x-auto border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-strip font-bold uppercase text-ink-muted">
              <tr>
                <th className="border-b border-line px-3 py-2">Bahan</th>
                <th className="border-b border-line px-3 py-2 text-right">Qty Order</th>
                <th className="border-b border-line px-3 py-2 text-right">Kebutuhan</th>
                <th className="border-b border-line px-3 py-2 text-right">Tercatat</th>
                <th className="border-b border-line px-3 py-2 text-right">Kurang</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-ink-muted">
                    Belum ada BOM untuk item pada style order ini.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.material_id} className="border-b border-line">
                    <td className="px-3 py-1.5 font-mono">
                      {r.material_code} — {r.material_name}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono">{r.order_qty} pcs</td>
                    <td className="px-3 py-1.5 text-right font-mono">
                      {r.required_qty} {r.unit}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono">
                      {r.recorded_qty} {r.unit}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-danger">
                      {r.shortage_qty} {r.unit}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function MasterProduksiPage() {
  return (
    <SmbdTabsPage
      title="Master Produksi"
      description="Kelola lini produksi, standar QC, jenis cacat, bahan baku, harga penawaran supplier, kategori bahan, dan Bill of Materials (BOM)."
      tabs={[
        { id: 'lines', label: 'Lini Produksi', content: <SmbdCrudTab config={productionLinesConfig} /> },
        { id: 'qc', label: 'Standar QC', content: <SmbdCrudTab config={qcStandardsConfig} /> },
        { id: 'defects', label: 'Jenis Cacat', content: <SmbdCrudTab config={defectTypesConfig} /> },
        { id: 'materials', label: 'Bahan Baku', content: <SmbdCrudTab config={rawMaterialsConfig} /> },
        { id: 'supplier-prices', label: 'Harga Supplier', content: <SmbdCrudTab config={supplierMaterialsConfig} /> },
        { id: 'categories', label: 'Kategori Bahan', content: <SmbdCrudTab config={materialCategoriesConfig} /> },
        {
          id: 'bom',
          label: 'BOM',
          content: <SmbdCrudTab config={bomConfig} footer={<BomRequirementCalculator />} />,
        },
      ]}
    />
  );
}
