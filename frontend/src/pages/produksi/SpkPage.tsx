import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Checkbox, Input, Select } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { orderApi } from '../../lib/api/order';
import { produksiApi, type SpkRow } from '../../lib/api/produksi';
import { formatDate, formatNumber, formatStatus } from '../../lib/format';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { MSG_POSITIVE_NUMBER, MSG_REQUIRED, mustBeChecked, positiveNumber, required, validateForm } from '../../lib/validation';
import { Card, DataTable, PageHeader, sortSizes, useLoad, type Col } from '../order/shared';
import { integerNumber, orderLabel, toNumber, useProductionOrders } from './common';

// SCR-11 Surat Perintah Kerja (FSD-2.10, KONTRAK 15.5).
// PPIC: form Ajukan SPK + daftar semua SPK. `/spk?order={id}` membuka form dengan order terpilih (KONTRAK 15.4).
// Supervisor dan QC: menu "SPK Disetujui", hanya lihat, dengan filter Order dan Lini (KONTRAK 15.3, 14.5).

const styleText = (s: SpkRow) => `${s.item_code} · ${s.item_name} · ${s.color}`;

export default function SpkPage() {
  const { user } = useAuth();
  const isPpic = user?.role_code === 'PPIC';
  const onlyApproved = user?.role_code === 'SPV' || user?.role_code === 'QC';
  const [params] = useSearchParams();

  const [orderFilter, setOrderFilter] = useState('');
  const [lineFilter, setLineFilter] = useState('');
  const list = useLoad(
    () => produksiApi.spkList({ order_id: orderFilter || undefined, line_id: lineFilter || undefined }),
    [orderFilter, lineFilter],
  );
  // Pilihan filter diambil dari semua SPK yang boleh dilihat (Supervisor/QC tidak punya akses daftar lini)
  const all = useLoad(() => (onlyApproved ? produksiApi.spkList() : Promise.resolve({ rows: [] as SpkRow[] })), [onlyApproved]);
  const filterOptions = useMemo(() => {
    const rows = all.data?.rows ?? [];
    const orders = new Map(rows.map((r) => [r.order_id, r.order_code]));
    const lines = new Map(rows.map((r) => [r.line_id, r.line_name]));
    return {
      orders: [...orders].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
      lines: [...lines].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
    };
  }, [all.data]);

  const [flash, setFlash] = useState<string | null>(null);
  const rows = list.data?.rows ?? [];

  const columns: Col<SpkRow>[] = [
    { key: 'no', header: 'Nomor SPK', render: (s) => <span className="font-semibold">{s.spk_no}</span> },
    { key: 'order', header: 'Order', render: (s) => s.order_code },
    { key: 'style', header: 'Style', render: styleText },
    { key: 'lini', header: 'Lini', render: (s) => s.line_name },
    { key: 'jumlah', header: 'Jumlah', align: 'right', render: (s) => formatNumber(s.total_qty) },
    { key: 'target', header: 'Target', render: (s) => formatDate(s.target_date) },
    ...(onlyApproved ? [] : [{ key: 'status', header: 'Status', render: (s: SpkRow) => <Badge status={s.status} /> }]),
  ];

  return (
    <div>
      <PageHeader
        title={onlyApproved ? 'SPK Disetujui' : 'Surat Perintah Kerja'}
        subtitle={onlyApproved ? 'SPK yang sudah boleh dikerjakan (hanya lihat)' : 'Ajukan SPK per style; Pimpinan yang menyetujui'}
      />

      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => setFlash(null)} />}

      {isPpic && (
        <SubmitSpkForm
          initialOrderId={params.get('order') ?? ''}
          onDone={async (message) => {
            setFlash(message);
            await list.reload();
          }}
        />
      )}

      {onlyApproved && (
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <Select
            label="Order"
            containerClassName="w-56"
            value={orderFilter}
            onChange={(e) => setOrderFilter(e.target.value)}
            options={[{ value: '', label: 'Semua order' }, ...filterOptions.orders]}
          />
          <Select
            label="Lini"
            containerClassName="w-48"
            value={lineFilter}
            onChange={(e) => setLineFilter(e.target.value)}
            options={[{ value: '', label: 'Semua lini' }, ...filterOptions.lines]}
          />
        </div>
      )}

      <Card title={onlyApproved ? undefined : 'Daftar SPK'}>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(s) => s.spk_id}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          emptyMessage={onlyApproved ? 'Belum ada SPK yang disetujui.' : 'Belum ada SPK.'}
        />
        {!list.loading && !list.error && (
          <p className="mt-3 text-[12.5px] text-ink-muted">Menampilkan {formatNumber(rows.length)} data</p>
        )}
      </Card>
    </div>
  );
}

// Revisi C5: tanggal lokal dan penambahan hari kerja (Minggu tidak dihitung)
function todayLocalStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addWorkDays(start: string, days: number): string {
  const d = new Date(`${start}T00:00:00`);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) added += 1;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function SubmitSpkForm({ initialOrderId, onDone }: { initialOrderId: string; onDone: (message: string) => Promise<void> }) {
  const orders = useProductionOrders();
  const [orderId, setOrderId] = useState(initialOrderId);
  const [styleId, setStyleId] = useState('');
  const [lineId, setLineId] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [sizes, setSizes] = useState<{ size: string; qty: string; remaining: number }[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const order = useLoad(() => (orderId ? orderApi.order(orderId) : Promise.resolve(null)), [orderId]);
  // Status kesiapan bahan setiap style di order terpilih (ditampilkan di dropdown Style)
  const readiness = useLoad(async () => {
    const details = order.data?.details ?? [];
    const headers = await Promise.all(details.map((d) => produksiApi.styleMaterials(d.id)));
    return Object.fromEntries(headers.map((h) => [h.order_detail_id.toUpperCase(), h.readiness]));
  }, [order.data]);
  const lines = useLoad(() => (styleId ? produksiApi.productionLines(styleId) : Promise.resolve([])), [styleId]);

  const details = order.data?.details ?? [];
  const style = details.find((d) => d.id === styleId);

  // T-08: jumlah per ukuran terisi otomatis dari order (qty − cancelled_qty) dan boleh diubah PPIC
  useEffect(() => {
    if (!style) {
      setSizes([]);
      return;
    }
    // Ukuran yang sudah dibatalkan penuh (sisa 0) tidak ikut SPK; sp_submit_spk tidak mewajibkan semua ukuran
    const bySize = new Map(style.sizes.filter((z) => z.qty - z.cancelled_qty > 0).map((z) => [z.size, z.qty - z.cancelled_qty]));
    setSizes(
      sortSizes([...bySize.keys()]).map((size) => {
        const remaining = bySize.get(size) ?? 0;
        return { size, qty: String(remaining), remaining };
      }),
    );
  }, [style]);

  useEffect(() => {
    const first = lines.data?.[0];
    setLineId(first ? first.id : '');
  }, [lines.data]);

  // Revisi C5: perkiraan target selesai dari kapasitas lini.
  // Perkiraan = hari ini + pembulatan ke atas (jumlah SPK ÷ kapasitas pcs/hari) hari kerja (Minggu dilewati),
  // dan tidak boleh melewati deadline order.
  const totalQty = sizes.reduce((a, z) => a + (Number(z.qty) || 0), 0);
  const line = (lines.data ?? []).find((l) => l.id === lineId);
  const capacity = Number(line?.capacity_pcs_per_day ?? 0);
  const workDays = capacity > 0 && totalQty > 0 ? Math.ceil(totalQty / capacity) : 0;
  const estimatedDate = workDays > 0 ? addWorkDays(todayLocalStr(), workDays) : '';
  const deadline = order.data?.deadline ? String(order.data.deadline).slice(0, 10) : '';
  const [autoTarget, setAutoTarget] = useState(true);
  useEffect(() => {
    if (autoTarget && estimatedDate) setTargetDate(estimatedDate);
  }, [autoTarget, estimatedDate]);
  const targetHint = estimatedDate
    ? `Perkiraan ${formatDate(estimatedDate)}: ${formatNumber(totalQty)} pcs ÷ ${formatNumber(capacity)} pcs/hari = ${workDays} hari kerja.` +
      (deadline && estimatedDate > deadline ? ` Melewati deadline order (${formatDate(deadline)}).` : '')
    : undefined;

  function reset() {
    setStyleId('');
    setTargetDate('');
    setAutoTarget(true);
    setConfirmed(false);
    setErrors({});
    setFormError(null);
  }

  async function submit() {
    const e = validateForm(
      { order: orderId, order_detail_id: styleId, line_id: lineId, target_date: targetDate, materials_complete_confirmed: confirmed },
      {
        order: [required()],
        order_detail_id: [required()],
        line_id: [required()],
        target_date: [required()],
        materials_complete_confirmed: [mustBeChecked()],
      },
    );
    // Jumlah per ukuran: wajib, bilangan bulat, > 0, dan tidak melebihi sisa order ukuran itu (KONTRAK 14.5)
    const sizeRule = [required(), positiveNumber(), integerNumber(MSG_POSITIVE_NUMBER)];
    if (!e.target_date && deadline && targetDate > deadline) {
      e.target_date = `Target selesai tidak boleh melewati deadline order (${formatDate(deadline)}).`;
    }
    if (sizes.length === 0) e.sizes = MSG_REQUIRED;
    else {
      const bad = sizes.map((s) => validateForm({ qty: s.qty }, { qty: sizeRule }).qty).find(Boolean);
      const over = sizes.find((s) => toNumber(s.qty) > s.remaining);
      if (bad) e.sizes = bad;
      else if (over) e.sizes = `Jumlah ukuran ${over.size} melebihi sisa order (${formatNumber(over.remaining)}).`;
    }
    const parsed = sizes.map((s) => ({ size: s.size, qty: toNumber(s.qty) }));
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      const res = await produksiApi.submitSpk({
        order_detail_id: styleId,
        line_id: lineId,
        target_date: targetDate,
        sizes: parsed,
        materials_complete_confirmed: confirmed,
      });
      reset();
      await onDone(`SPK ${res.data.spk_no} berhasil diajukan dan menunggu persetujuan Pimpinan.`);
    } catch (err) {
      const api = parseApiError(err);
      setFormError(api.message);
      const fe = toFieldErrorMap(api.errors);
      // Pesan field "sizes" / "sizes.0.qty" dari backend ditampilkan di bawah tabel jumlah per ukuran
      const sizeMsg = Object.entries(fe).find(([k]) => k.startsWith('sizes'))?.[1];
      if (sizeMsg) fe.sizes = sizeMsg;
      setErrors(fe);
    } finally {
      setSaving(false);
    }
  }

  const total = sizes.reduce((a, s) => a + (Number(s.qty) || 0), 0);
  const cell = 'border-b border-line-table px-3 py-2.5 text-right';

  return (
    <Card title="Ajukan SPK" className="mb-5">
      {formError && <Alert className="mb-4" variant="danger" message={formError} />}
      {orders.error && <Alert className="mb-4" variant="danger" title="Gagal memuat order" message={orders.error} onRetry={orders.reload} />}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Select
          label="Order"
          required
          placeholder={orders.loading ? 'Memuat...' : 'Pilih order'}
          value={orderId}
          onChange={(e) => {
            setOrderId(e.target.value);
            reset();
          }}
          options={(orders.data ?? []).map((o) => ({ value: o.order_id, label: orderLabel(o) }))}
          error={errors.order}
          hint="Hanya order berstatus Disetujui atau Dalam Produksi."
        />
        <Select
          label="Style"
          required
          placeholder={orderId ? 'Pilih style' : 'Pilih order dulu'}
          disabled={!orderId || order.loading}
          value={styleId}
          onChange={(e) => setStyleId(e.target.value)}
          options={details.map((d) => {
            const r = readiness.data?.[d.id.toUpperCase()];
            return {
              value: d.id,
              label: `${d.item_code} · ${d.buyer_style_name ?? d.item_name} · ${d.color}${r ? ` (bahan: ${formatStatus(r)})` : ''}`,
            };
          })}
          error={errors.order_detail_id}
        />
        <Input
          label="Target selesai"
          required
          type="date"
          value={targetDate}
          max={deadline || undefined}
          onChange={(e) => {
            setAutoTarget(false);
            setTargetDate(e.target.value);
          }}
          error={errors.target_date}
          hint={targetHint}
        />
        <Select
          label="Lini produksi"
          required
          placeholder={styleId ? (lines.loading ? 'Memuat...' : 'Pilih lini') : 'Pilih style dulu'}
          disabled={!styleId}
          value={lineId}
          onChange={(e) => setLineId(e.target.value)}
          options={(lines.data ?? []).map((l) => ({ value: l.id, label: `${l.line_name} · ${l.supervisor_name}` }))}
          error={errors.line_id}
        />
        <div className="border border-line bg-strip px-3 py-2.5 md:col-span-2 xl:col-span-4">
          <Checkbox
            label="Bahan baku style ini sudah lengkap. Setelah SPK diajukan, data bahan style tidak dapat ditambah atau diubah."
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            error={errors.materials_complete_confirmed}
          />
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-1.5 text-[12.5px] font-semibold text-ink">
          Jumlah per ukuran<span className="ml-0.5 text-danger">*</span>{' '}
          <span className="font-normal text-ink-muted">(terisi otomatis dari order: jumlah − batal; boleh diubah)</span>
        </p>
        {sizes.length === 0 ? (
          <p className="border border-line bg-zebra px-3 py-2 text-sm text-ink-muted">
            {style ? 'Semua ukuran style ini sudah dibatalkan, tidak ada yang bisa dibuatkan SPK.' : 'Pilih style untuk mengisi jumlah per ukuran.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="text-[12px] text-ink-muted">
                  <th className="border-b border-line px-3 py-2.5 text-left font-bold">Ukuran</th>
                  {sizes.map((s) => (
                    <th key={s.size} className="border-b border-line px-3 py-2.5 text-right font-bold">
                      {s.size}
                    </th>
                  ))}
                  <th className="border-b border-line px-3 py-2.5 text-right font-bold">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border-b border-line-table px-3 py-2.5 text-left">Jumlah</td>
                  {sizes.map((s, i) => (
                    <td key={s.size} className={cell}>
                      <input
                        type="number"
                        min={1}
                        max={s.remaining}
                        aria-label={`Jumlah ukuran ${s.size}`}
                        className="w-20 border border-line bg-surface px-2 py-1 text-right focus:border-brand focus:outline-none"
                        value={s.qty}
                        onChange={(e) => setSizes((all) => all.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                      />
                      <span className="mt-0.5 block text-[11px] text-ink-muted">maks {formatNumber(s.remaining)}</span>
                    </td>
                  ))}
                  <td className={`${cell} font-semibold`}>{formatNumber(total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {errors.sizes && <p className="mt-1 text-xs font-medium text-danger">{errors.sizes}</p>}
      </div>

      <div className="mt-4 flex justify-end">
        <Button className="px-6" loading={saving} onClick={submit}>
          Ajukan SPK
        </Button>
      </div>
    </Card>
  );
}
