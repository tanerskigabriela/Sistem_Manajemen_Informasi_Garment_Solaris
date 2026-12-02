import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Input } from '../../components/ui';
import { formatCurrency, formatDate, formatPercent } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi, type PriceHistoryRow } from '../../lib/api/order';
import { required, validateForm } from '../../lib/validation';
import { DataTable, type Col } from './shared';

// Isi SCR-07 Riwayat Harga (FSD 2.5, mockup Gambar 3.7).
// Dipakai di halaman /riwayat-harga dan di dialog "Lihat Riwayat Harga" pada SCR-05 (AF-1).
// Tombol Pakai hanya muncul bila onUse diisi (dibuka dari SCR-05).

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
  const [q, setQ] = useState(initialQuery);
  const [qError, setQError] = useState<string | null>(null);
  const [rows, setRows] = useState<PriceHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 2. Cari
  async function search(keyword = q) {
    const errors = validateForm({ keyword }, { keyword: [required()] });
    setQError(errors.keyword ?? null);
    if (errors.keyword) return;
    setError(null);
    setLoading(true);
    try {
      setRows(await orderApi.priceHistory(keyword.trim()));
    } catch (err) {
      setRows(null);
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  // Dibuka dari SCR-05 dengan kata kunci terisi: langsung cari
  useEffect(() => {
    if (initialQuery) void search(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns: Col<PriceHistoryRow>[] = [
    { key: 'order', header: 'Kode Order', render: (r) => r.order_code },
    { key: 'tgl', header: 'Tanggal', render: (r) => formatDate(r.order_date) },
    { key: 'kode', header: 'Kode Barang', render: (r) => r.item_code },
    { key: 'style', header: 'Nama Style', render: (r) => `${r.buyer_style_name ?? r.item_name} (${r.color})` },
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
      {/* 1. Kata kunci */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Input
          label="Kata kunci"
          required
          placeholder="Kode barang, nama style, atau buyer (contoh: BRT-KS-0001)"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setQError(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && void search()}
          error={qError ?? undefined}
          containerClassName="flex-1"
        />
        <Button className="px-8 sm:mt-7" loading={loading} onClick={() => void search()}>
          Cari
        </Button>
      </div>

      {error && <Alert variant="danger" title="Gagal memuat data" message={error} onRetry={() => void search()} />}

      {/* Pencarian pertama (misalnya dibuka dari SCR-05) belum punya hasil: tampilkan teks memuat */}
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
    </div>
  );
}
