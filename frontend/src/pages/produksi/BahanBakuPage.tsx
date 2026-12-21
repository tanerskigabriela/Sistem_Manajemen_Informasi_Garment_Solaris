import { useState } from 'react';
import { Alert, Badge, Button, Checkbox, Input, RadioGroup, Select } from '../../components/ui';
import { orderApi } from '../../lib/api/order';
import { produksiApi, type MaterialInput, type MaterialRequirement, type OrderMaterial } from '../../lib/api/produksi';
import { formatNumber } from '../../lib/format';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { mustBeChecked, positiveNumber, required, validateForm } from '../../lib/validation';
import { Card, DataTable, PageHeader, today, useLoad, type Col } from '../order/shared';
import { orderLabel, toNumber, useProductionOrders } from './common';

// SCR-10 Bahan Baku per Style (FSD-2.9, mockup Gambar 3.10). Hanya PPIC.
// Kiri: form Catat / Ubah Bahan. Kanan: status kesiapan style + daftar bahan (KONTRAK 15.5).
// Bahan dipilih dari master bahan baku (KONTRAK v2), bukan diketik bebas.

interface FormState {
  material_id: string;
  qty: string;
  unit: string;
  source: 'BUYER' | 'SUPPLIER';
  supplier_id: string;
  material_price: string;
  received_date: string;
  eligibility_confirmed: boolean;
}

const emptyForm = (): FormState => ({
  material_id: '',
  qty: '',
  unit: '',
  source: 'SUPPLIER',
  supplier_id: '',
  material_price: '',
  received_date: today(),
  eligibility_confirmed: false,
});

export default function BahanBakuPage() {
  const orders = useProductionOrders();
  const rawMaterials = useLoad(() => produksiApi.rawMaterials(), []);
  const suppliers = useLoad(() => produksiApi.suppliers(), []);

  const [orderId, setOrderId] = useState('');
  const [styleId, setStyleId] = useState('');
  const order = useLoad(() => (orderId ? orderApi.order(orderId) : Promise.resolve(null)), [orderId]);
  const style = useLoad(() => (styleId ? produksiApi.styleMaterials(styleId) : Promise.resolve(null)), [styleId]);
  // Revisi C3: jumlah acuan dari BOM (garment.fn_material_requirement)
  const requirement = useLoad(
    () => (styleId ? produksiApi.materialRequirement(styleId) : Promise.resolve(null)),
    [styleId],
  );
  const reqRows = requirement.data?.items ?? [];

  const [editing, setEditing] = useState<OrderMaterial | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const header = style.data;
  const locked = Boolean(header?.locked);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function startEdit(m: OrderMaterial | null) {
    setEditing(m);
    setErrors({});
    setFormError(null);
    setForm(
      m
        ? {
            material_id: m.material_id,
            qty: String(m.qty),
            unit: m.unit,
            source: m.source,
            supplier_id: m.supplier_id ?? '',
            material_price: m.material_price == null ? '' : String(m.material_price),
            received_date: m.received_date,
            eligibility_confirmed: false,
          }
        : emptyForm(),
    );
  }

  function pickMaterial(id: string) {
    const rm = (rawMaterials.data ?? []).find((r) => r.id === id);
    setForm((f) => ({ ...f, material_id: id, unit: rm?.unit ?? f.unit }));
  }

  function validate(): Record<string, string> {
    const supplierMsg = 'Supplier dan harga bahan wajib diisi untuk bahan dari supplier.';
    const fromSupplier = form.source === 'SUPPLIER';
    // Saat mengubah bahan yang memang dari supplier, harga lama tidak ditampilkan ke PPIC:
    // kosong berarti harga tidak diubah. Bila asal diubah dari BUYER ke SUPPLIER, harga wajib diisi.
    const priceRequired = fromSupplier && (!editing || editing.source !== 'SUPPLIER');
    return validateForm(
      { order: orderId, style: styleId, ...form, unit: form.unit.trim() },
      {
        order: [required()],
        style: [required()],
        material_id: [required()],
        qty: [required(), positiveNumber()],
        unit: [required()],
        received_date: [required()],
        supplier_id: fromSupplier ? [required(supplierMsg)] : [],
        material_price: fromSupplier
          ? [...(priceRequired ? [required(supplierMsg)] : []), positiveNumber()]
          : [],
        eligibility_confirmed: [mustBeChecked()],
      },
    );
  }

  async function save() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    const price = toNumber(form.material_price);
    const body: MaterialInput = {
      material_id: form.material_id,
      qty: toNumber(form.qty),
      unit: form.unit.trim(),
      source: form.source,
      supplier_id: form.source === 'SUPPLIER' ? form.supplier_id : null,
      material_price: form.source === 'SUPPLIER' && !Number.isNaN(price) ? price : undefined,
      received_date: form.received_date,
      eligibility_confirmed: form.eligibility_confirmed,
    };
    if (form.source === 'BUYER') body.material_price = null;

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await produksiApi.updateMaterial(editing.id, body);
        setFlash('Bahan berhasil diubah.');
      } else {
        await produksiApi.addMaterial(styleId, body);
        setFlash('Bahan berhasil disimpan.');
      }
      startEdit(null);
      await style.reload();
      await requirement.reload();
    } catch (err) {
      const api = parseApiError(err);
      setFormError(api.message);
      setErrors(toFieldErrorMap(api.errors));
      if (api.errorCode === 'ERR-BHN-01') await style.reload();
    } finally {
      setSaving(false);
    }
  }

  // Peringatan bila jumlah yang dicatat kurang dari kebutuhan BOM (tidak memblokir simpan).
  const reqOfMaterial = reqRows.find((r) => r.material_id.toLowerCase() === form.material_id.toLowerCase());
  const reqHint = (() => {
    if (!reqOfMaterial) return form.material_id && reqRows.length > 0 ? 'Bahan ini tidak ada di BOM style ini.' : undefined;
    const already = Number(reqOfMaterial.recorded_qty) - (editing && editing.material_id.toLowerCase() === form.material_id.toLowerCase() ? Number(editing.qty) : 0);
    const need = Number(reqOfMaterial.required_qty) - already;
    const typed = toNumber(form.qty);
    const base = `Kebutuhan BOM ${formatNumber(reqOfMaterial.required_qty)} ${reqOfMaterial.unit}, sudah tercatat ${formatNumber(already)}.`;
    if (!Number.isNaN(typed) && need > 0 && typed < need) {
      return `${base} Masih kurang ${formatNumber(need - typed)} ${reqOfMaterial.unit}.`;
    }
    return base;
  })();

  const styles = order.data?.details ?? [];
  const materialOptions = (rawMaterials.data ?? []).map((r) => ({
    value: r.id,
    label: `${r.material_name}${r.color ? ` (${r.color})` : ''} · ${r.category_name}`,
  }));

  const reqColumns: Col<MaterialRequirement>[] = [
    { key: 'bahan', header: 'Bahan', render: (r) => `${r.material_code} · ${r.material_name}` },
    { key: 'perpcs', header: 'Per pcs', align: 'right', render: (r) => `${formatNumber(r.qty_per_pcs)} ${r.unit}` },
    { key: 'waste', header: 'Waste', align: 'right', render: (r) => `${formatNumber(r.waste_tolerance_pct)}%` },
    { key: 'butuh', header: 'Kebutuhan', align: 'right', render: (r) => `${formatNumber(r.required_qty)} ${r.unit}` },
    { key: 'catat', header: 'Tercatat', align: 'right', render: (r) => formatNumber(r.recorded_qty) },
    {
      key: 'kurang',
      header: 'Kurang',
      align: 'right',
      render: (r) =>
        Number(r.shortage_qty) > 0 ? (
          <span className="font-semibold text-danger">{formatNumber(r.shortage_qty)}</span>
        ) : (
          <Badge tone="success">Cukup</Badge>
        ),
    },
  ];

  const columns: Col<OrderMaterial>[] = [
    { key: 'bahan', header: 'Bahan', render: (m) => m.material_name },
    { key: 'jumlah', header: 'Jumlah', align: 'right', render: (m) => `${formatNumber(m.qty)} ${m.unit}` },
    { key: 'asal', header: 'Asal', render: (m) => (m.source === 'BUYER' ? 'Buyer' : m.supplier_name ?? 'Supplier') },
    { key: 'cek', header: 'Diperiksa oleh', render: (m) => m.checked_by_name },
    {
      key: 'aksi',
      header: 'Aksi',
      render: (m) =>
        locked ? (
          <span className="text-ink-subtle">—</span>
        ) : (
          <button type="button" className="font-semibold text-ink underline hover:text-brand" onClick={() => startEdit(m)}>
            Ubah
          </button>
        ),
    },
  ];

  return (
    <div>
      <PageHeader title="Bahan Baku" subtitle="Catat bahan per style sebelum SPK diajukan" />

      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => setFlash(null)} />}
      {orders.error && <Alert className="mb-4" variant="danger" title="Gagal memuat order" message={orders.error} onRetry={orders.reload} />}

      {/* KONTRAK 15.5: form di kiri, tabel bahan per style di kanan, tombol Ubah saja (T-07) */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card title={editing ? `Ubah bahan · ${editing.material_name}` : 'Catat bahan baku'}>
          {formError && <Alert className="mb-4" variant="danger" message={formError} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Order"
              required
              placeholder={orders.loading ? 'Memuat...' : 'Pilih order'}
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                setStyleId('');
                startEdit(null);
              }}
              options={(orders.data ?? []).map((o) => ({ value: o.order_id, label: orderLabel(o) }))}
              error={errors.order}
            />
            <Select
              label="Style"
              required
              placeholder={orderId ? 'Pilih style' : 'Pilih order dulu'}
              disabled={!orderId || order.loading}
              value={styleId}
              onChange={(e) => {
                setStyleId(e.target.value);
                startEdit(null);
              }}
              options={styles.map((d) => ({ value: d.id, label: `${d.item_code} · ${d.buyer_style_name ?? d.item_name} · ${d.color}` }))}
              error={errors.style}
            />
            <Select
              label="Bahan"
              required
              containerClassName="sm:col-span-2"
              placeholder={rawMaterials.loading ? 'Memuat...' : 'Pilih bahan'}
              disabled={locked}
              value={form.material_id}
              onChange={(e) => pickMaterial(e.target.value)}
              options={materialOptions}
              error={errors.material_id}
            />
            <Input
              label="Jumlah"
              required
              type="number"
              min={0}
              step="any"
              disabled={locked}
              value={form.qty}
              onChange={(e) => set('qty', e.target.value)}
              error={errors.qty}
              hint={reqHint}
            />
            <Input label="Satuan" required disabled={locked} value={form.unit} onChange={(e) => set('unit', e.target.value)} error={errors.unit} />
            <RadioGroup
              name="asal-bahan"
              label="Asal bahan"
              required
              inline
              disabled={locked}
              value={form.source}
              onChange={(v) => set('source', v as FormState['source'])}
              options={[
                { value: 'BUYER', label: 'Buyer' },
                { value: 'SUPPLIER', label: 'Supplier' },
              ]}
            />
            {form.source === 'SUPPLIER' ? (
              <Select
                label="Supplier"
                required
                placeholder="Pilih supplier"
                disabled={locked}
                value={form.supplier_id}
                onChange={(e) => set('supplier_id', e.target.value)}
                options={(suppliers.data ?? []).filter((s) => s.is_active).map((s) => ({ value: s.id, label: s.supplier_name }))}
                error={errors.supplier_id}
                hint="Supplier belum ada? Tambahkan dulu di menu Supplier."
              />
            ) : (
              <div className="hidden sm:block" />
            )}
            {form.source === 'SUPPLIER' && (
              <Input
                label="Harga bahan (Rp)"
                required={!editing || editing.source !== 'SUPPLIER'}
                type="number"
                min={0}
                step="any"
                disabled={locked}
                value={form.material_price}
                onChange={(e) => set('material_price', e.target.value)}
                error={errors.material_price}
                hint={editing?.source === 'SUPPLIER' ? 'Kosongkan bila harga tidak berubah.' : `per ${form.unit || 'satuan'}`}
              />
            )}
            <Input
              label="Tanggal diterima"
              required
              type="date"
              disabled={locked}
              value={form.received_date}
              onChange={(e) => set('received_date', e.target.value)}
              error={errors.received_date}
            />
            <div className="border border-line bg-strip px-3 py-2.5 sm:col-span-2">
              <Checkbox
                label="Bahan ini telah diperiksa dan dinyatakan layak (jumlah sesuai dan tidak cacat)."
                checked={form.eligibility_confirmed}
                disabled={locked}
                onChange={(e) => set('eligibility_confirmed', e.target.checked)}
                error={errors.eligibility_confirmed}
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            {editing && (
              <Button variant="secondary" onClick={() => startEdit(null)}>
                Batal
              </Button>
            )}
            <Button className="px-6" loading={saving} disabled={locked || !styleId} onClick={save}>
              {editing ? 'Simpan Perubahan' : 'Simpan Bahan'}
            </Button>
          </div>
        </Card>

        <Card
          title={
            header ? (
              <span className="flex flex-wrap items-center gap-2">
                Bahan untuk {header.item_code} {header.color}
                <Badge status={header.readiness} />
              </span>
            ) : (
              'Bahan per style'
            )
          }
        >
          {!styleId ? (
            <p className="py-6 text-center text-sm text-ink-muted">Pilih order dan style untuk melihat bahan yang sudah dicatat.</p>
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={header?.materials ?? []}
                rowKey={(m) => m.id}
                selectedKey={editing?.id}
                loading={style.loading}
                error={style.error}
                onRetry={style.reload}
                emptyMessage="Belum ada bahan yang dicatat untuk style ini (status: Belum Siap)."
              />
              {locked ? (
                <Alert
                  className="mt-4"
                  variant="warning"
                  message={`Data bahan ${header?.item_code} tidak dapat diubah karena SPK sudah diajukan/disetujui.`}
                />
              ) : (
                <p className="mt-3 text-[12px] text-ink-muted">
                  Salah input diperbaiki lewat Ubah. Setelah SPK diajukan, bahan style ini terkunci.
                </p>
              )}
            </>
          )}
        </Card>
      </div>

      {/* Revisi C3: asal-usul jumlah bahan = BOM × jumlah order × (1 + toleransi waste) */}
      {styleId && (
        <Card className="mt-5" title="Kebutuhan bahan dari BOM">
          <DataTable
            columns={reqColumns}
            rows={reqRows}
            rowKey={(r) => r.material_id}
            loading={requirement.loading}
            error={requirement.error}
            onRetry={requirement.reload}
            emptyMessage="Barang pada style ini belum punya BOM (Master Produksi > BOM)."
          />
          <p className="mt-3 text-[12px] text-ink-muted">
            Kebutuhan = jumlah per pcs × jumlah order (dikurangi batal) × (1 + toleransi waste), dihitung oleh garment.fn_material_requirement.
          </p>
        </Card>
      )}
    </div>
  );
}
