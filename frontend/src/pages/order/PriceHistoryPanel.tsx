import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Input, Select } from '../../components/ui';
import { formatCurrency, formatDate, formatPercent, formatStatus } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi, type PriceHistoryFilter, type PriceHistoryRow, type ProductType } from '../../lib/api/order';
import { ColorChip, DataTable, type Col } from './shared';

// Isi SCR-07 Riwayat Harga (FSD 2.5, mockup Gambar 3.7).
// Dipakai di halaman /riwayat-harga dan di dialog "Lihat Riwayat Harga" pada SCR-05 (AF-1).
// Tombol Pakai hanya muncul bila onUse diisi (dibuka dari SCR-05).
// Revisi dosen 17/12: data langsung tampil saat dibuka; dipersempit dengan kata kunci,
// dropdown nilai tetap (jenis produk, status order, skema), dan rentang tanggal order.
// Buyer sengaja tidak dijadikan dropdown karena jumlahnya terus bertambah: cukup lewat kata kunci.

const ORDER_STATUSES = ['MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DITOLAK', 'DITARIK', 'DALAM_PRODUKSI', 'SELESAI', 'DIBATALKAN'];
const SCHEMES = [
  { value: 'FOB', label: 'FOB (bahan dari pabrik)' },
  { value: 'CMT', label: 'CMT (bahan dari buyer)' },
];
const emptyFilter = (q = ''): Required<PriceHistoryFilter> => ({
  q,
  type_code: '',
  status: '',
  scheme: '',
  date_from: '',
  date_to: '',
});

function materialText(row: PriceHistoryRow): string {
  if (row.materials.length === 0) return row.scheme === 'CMT' ? '— (CMT, bahan dari buyer)' : '—';
  return row.materials
    .map((m) =>
      m.material_price == null
        ? `${m.material_name} (bahan dari buyer)`
        : `${m.material_name} ${formatCurrency(m.material_price, 'IDR')}${m.unit ? `/${m.unit}` : ''}`,
    )
    .join('; ');
}

export default function PriceHistoryPanel({
  initialQuery = '',
  onUse,
  canUse,
}: {
  initialQuery?: string;
  onUse?: (row: PriceHistoryRow) => void;
  canUse?: (row: PriceHistoryRow) => boolean;
}) {
  const [filter, setFilter] = useState(() => emptyFilter(initialQuery));
  const [dateError, setDateError] = useState<string | null>(null);
  const [types, setTypes] = useState<ProductType[]>([]);
  const [rows, setRows] = useState<PriceHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (patch: Partial<PriceHistoryFilter>) => setFilter((f) => ({ ...f, ...patch }));

  // 2. Tampilkan data sesuai filter (semua filter boleh kosong)
  async function search(f = filter) {
    if (f.date_from && f.date_to && f.date_from > f.date_to) {
      setDateError('Tanggal awal tidak boleh melebihi tanggal akhir.');
      return;
    }
    setDateError(null);
    setError(null);
    setLoading(true);
    try {
      setRows(await orderApi.priceHistory({ ...f, q: f.q.trim() }));
    } catch (err) {
      setRows(null);
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    const f = emptyFilter();
    setFilter(f);
    void search(f);
  }

  // Saat dibuka: daftar jenis produk untuk dropdown, lalu data langsung dimuat
  useEffect(() => {
    orderApi.productTypes().then(setTypes).catch(() => setTypes([]));
    void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns: Col<PriceHistoryRow>[] = [
    { key: 'order', header: 'Kode Order', render: (r) => r.order_code },
    { key: 'tgl', header: 'Tanggal', render: (r) => formatDate(r.order_date) },
    { key: 'kode', header: 'Kode Barang', render: (r) => r.item_code },
    { key: 'style', header: 'Nama Style', render: (r) => r.buyer_style_name ?? r.item_name },
    { key: 'warna', header: 'Warna', render: (r) => <ColorChip color={r.color} /> },
    { key: 'buyer', header: 'Buyer', render: (r) => <span title={r.buyer_name}>{r.buyer_code}</span> },
    {
      key: 'harga',
      header: 'Harga/pcs',
      align: 'right',
      render: (r) => (
        <>
          {formatCurrency(r.unit_price, r.currency)}
          {r.discount_pct > 0 && <span className="block text-xs text-ink-muted">diskon {formatPercent(r.discount_pct)}</span>}
        </>
      ),
    },
    { key: 'bahan', header: 'Harga bahan', render: (r) => <span className="whitespace-normal">{materialText(r)}</span> },
    { key: 'status', header: 'Status', render: (r) => <Badge status={r.order_status} /> },
    ...(onUse
      ? [
          {
            key: 'aksi',
            header: '',
            render: (r: PriceHistoryRow) =>
              canUse && !canUse(r) ? (
                <span className="text-xs text-ink-subtle" title="Kode barang milik buyer lain">
                  —
                </span>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => onUse(r)}>
                  Pakai
                </Button>
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* 1. Filter: kata kunci, dropdown nilai tetap, rentang tanggal order */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Input
          label="Kata kunci"
          placeholder="Kode barang, nama style, atau buyer"
          value={filter.q}
          onChange={(e) => set({ q: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && void search()}
          containerClassName="sm:col-span-2 lg:col-span-3"
        />
        <Select
          label="Jenis produk"
          value={filter.type_code}
          onChange={(e) => set({ type_code: e.target.value })}
          placeholder="Semua jenis"
          options={types.map((t) => ({ value: t.type_code, label: t.type_name }))}
        />
        <Select
          label="Status order"
          value={filter.status}
          onChange={(e) => set({ status: e.target.value })}
          placeholder="Semua status"
          options={ORDER_STATUSES.map((st) => ({ value: st, label: formatStatus(st) }))}
        />
        <Select
          label="Skema"
          value={filter.scheme}
          onChange={(e) => set({ scheme: e.target.value })}
          placeholder="Semua skema"
          options={SCHEMES}
        />
        <Input
          label="Tanggal order dari"
          type="date"
          value={filter.date_from}
          onChange={(e) => {
            set({ date_from: e.target.value });
            setDateError(null);
          }}
        />
        <Input
          label="Sampai"
          type="date"
          value={filter.date_to}
          min={filter.date_from || undefined}
          onChange={(e) => {
            set({ date_to: e.target.value });
            setDateError(null);
          }}
          error={dateError ?? undefined}
        />
        <div className="flex items-end gap-2">
          <Button className="flex-1" loading={loading} onClick={() => void search()}>
            Terapkan
          </Button>
          <Button variant="secondary" onClick={reset} disabled={loading}>
            Reset
          </Button>
        </div>
      </div>

      {error && <Alert variant="danger" title="Gagal memuat data" message={error} onRetry={() => void search()} />}

      {/* Pemuatan pertama belum punya hasil: tampilkan teks memuat */}
      {loading && rows === null && <p className="text-sm text-ink-muted">Memuat riwayat harga...</p>}

      {/* 3. Tabel riwayat harga */}
      {rows && (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.order_detail_id}
          loading={loading}
          emptyMessage="Riwayat harga tidak ditemukan."
        />
      )}
      {rows && rows.length > 0 && (
        <p className="text-xs text-ink-muted">Menampilkan {rows.length} style order terbaru. Persempit dengan filter bila data yang dicari belum muncul.</p>
      )}
    </div>
  );
}
