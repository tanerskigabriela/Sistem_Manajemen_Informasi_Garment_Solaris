import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, RadioGroup, Select } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi, type ShipmentHistory } from '../../lib/api/order';
import { required, validateForm } from '../../lib/validation';
import { Card, DataTable, PageHeader, useLoad } from './shared';

// SCR-18 Riwayat Pengiriman (FSD 2.16, mockup Gambar 3.18). PPIC dan Pimpinan.
// KONTRAK 15.5 (T-15): pilihan awal Semua order, daftar langsung tampil; bisa disaring Per Order atau Per Buyer.
// Pilihan buyer diambil dari daftar order, karena GET /buyers tidak dibuka untuk PPIC.

type View = 'ALL' | 'ORDER' | 'BUYER';
type Row = ShipmentHistory['shipments'][number];

export default function ShipmentHistoryPage() {
  const orders = useLoad(() => orderApi.orders({ per_page: 100 }), []);
  const [view, setView] = useState<View>('ALL');
  const [key, setKey] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [result, setResult] = useState<ShipmentHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const orderOptions = useMemo(
    () => (orders.data?.rows ?? []).map((o) => ({ value: o.order_id, label: `${o.order_code} · ${o.buyer_code}` })),
    [orders.data],
  );
  const buyerOptions = useMemo(() => {
    const map = new Map<string, string>();
    (orders.data?.rows ?? []).forEach((o) => map.set(o.buyer_id, `${o.buyer_name} (${o.buyer_code})`));
    return [...map.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [orders.data]);

  function changeView(v: View) {
    setView(v);
    setKey('');
    setKeyError(null);
    setError(null);
    if (v === 'ALL') void load('ALL', '');
    else setResult(null);
  }

  async function load(v: View, k: string) {
    setError(null);
    setLoading(true);
    try {
      setResult(
        await orderApi.shipmentHistory(
          v === 'ALL' ? {} : v === 'ORDER' ? { view: v, order_id: k } : { view: v, buyer_id: k },
        ),
      );
    } catch (err) {
      setResult(null);
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  // Saat halaman dibuka: langsung tampilkan semua pengiriman (T-15)
  useEffect(() => {
    void load('ALL', '');
  }, []);

  // 3. Tampilkan (untuk Per Order / Per Buyer, kata kunci wajib)
  function show() {
    if (view === 'ALL') return void load('ALL', '');
    const errors = validateForm({ key }, { key: [required()] });
    setKeyError(errors.key ?? null);
    if (errors.key) return;
    void load(view, key);
  }

  return (
    <div className="space-y-5">
      <PageHeader code="SCR-18" title="Riwayat Pengiriman" subtitle="Semua order, per order, atau per buyer" />

      <Card>
        <div className="grid items-start gap-4 md:grid-cols-[1fr_1.6fr_auto]">
          {/* 1. Jenis tampilan */}
          <RadioGroup
            name="view"
            label="Jenis tampilan"
            required
            value={view}
            onChange={(v) => changeView(v as View)}
            options={[
              { value: 'ALL', label: 'Semua order' },
              { value: 'ORDER', label: 'Per Order' },
              { value: 'BUYER', label: 'Per Buyer' },
            ]}
          />

          {/* 2. Kode order / buyer */}
          <Select
            label={view === 'BUYER' ? 'Buyer' : 'Kode order'}
            required={view !== 'ALL'}
            disabled={view === 'ALL'}
            placeholder={
              view === 'ALL' ? 'Tidak perlu dipilih' : orders.loading ? 'Memuat...' : view === 'ORDER' ? 'Pilih kode order' : 'Pilih buyer'
            }
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setKeyError(null);
            }}
            options={view === 'BUYER' ? buyerOptions : orderOptions}
            error={keyError ?? undefined}
          />

          {/* 3. Tampilkan */}
          <Button className="mt-0 px-8 md:mt-7" loading={loading} onClick={show}>
            Tampilkan
          </Button>
        </div>
        {orders.error && <Alert className="mt-4" variant="danger" message={orders.error} onRetry={orders.reload} />}
      </Card>

      {error && <Alert variant="danger" title="Gagal memuat data" message={error} onRetry={show} />}

      {result && (
        <>
          {/* 4 dan 6. Tabel riwayat + tautan surat jalan */}
          <DataTable
            columns={[
              { key: 'tgl', header: 'Tanggal', render: (r: Row) => formatDate(r.ship_date) },
              { key: 'order', header: 'Kode order', render: (r: Row) => r.order_code },
              { key: 'buyer', header: 'Buyer', render: (r: Row) => r.buyer_name },
              { key: 'style', header: 'Style', render: (r: Row) => r.styles },
              { key: 'qty', header: 'Jumlah', align: 'right', render: (r: Row) => formatNumber(r.total_qty) },
              {
                key: 'sj',
                header: 'No. surat jalan',
                render: (r: Row) => (
                  <Link className="font-semibold underline hover:text-brand" to={`/pengiriman/${r.id}/surat-jalan`}>
                    {r.delivery_note_no}
                  </Link>
                ),
              },
              { key: 'eksp', header: 'Ekspedisi', render: (r: Row) => r.expedition_name },
            ]}
            rows={result.shipments}
            rowKey={(r) => r.id}
            loading={loading}
            emptyMessage="Belum ada pengiriman."
          />

          {/* 5. Sisa kiriman per order. Untuk Semua order hanya order yang masih bersisa. */}
          {result.remaining.length > 0 && (
            <div className="space-y-2">
              {result.remaining.filter((o) => view !== 'ALL' || o.remaining_qty > 0).map((o) => (
                <Alert
                  key={o.order_id}
                  variant="info"
                  message={
                    o.remaining_qty > 0
                      ? `Sisa kiriman ${o.order_code}: ${formatNumber(o.remaining_qty)} pcs (${o.styles
                          .map((st) => `${st.item_code} ${st.color}`)
                          .join(', ')}).`
                      : `Order ${o.order_code} sudah terkirim seluruhnya.`
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
