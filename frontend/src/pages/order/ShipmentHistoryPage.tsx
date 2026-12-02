import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Select } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi, type ShipmentHistory } from '../../lib/api/order';
import { MSG_REQUIRED } from '../../lib/validation';
import { Card, DataTable, PageHeader, useLoad } from './shared';

// SCR-18 Riwayat Pengiriman (FSD 2.16, mockup Gambar 3.18). PPIC dan Pimpinan.
// Pilihan buyer diambil dari daftar order, karena GET /buyers tidak dibuka untuk PPIC.

type View = 'ORDER' | 'BUYER';
type Row = ShipmentHistory['shipments'][number];

export default function ShipmentHistoryPage() {
  const orders = useLoad(() => orderApi.orders({ per_page: 100 }), []);
  const [view, setView] = useState<View>('ORDER');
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
    setResult(null);
  }

  // 3. Tampilkan
  async function show() {
    if (!key) {
      setKeyError(MSG_REQUIRED);
      return;
    }
    setKeyError(null);
    setError(null);
    setLoading(true);
    try {
      setResult(await orderApi.shipmentHistory(view === 'ORDER' ? { view, order_id: key } : { view, buyer_id: key }));
    } catch (err) {
      setResult(null);
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader code="SCR-18" title="Riwayat Pengiriman" subtitle="Per order atau per buyer" />

      <Card>
        <div className="grid items-start gap-4 md:grid-cols-[1fr_1.6fr_auto]">
          {/* 1. Jenis tampilan */}
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink">
              Jenis tampilan <span className="text-danger">*</span>
            </legend>
            <div className="flex h-10 items-center gap-5 text-sm">
              {(
                [
                  ['ORDER', 'Per Order'],
                  ['BUYER', 'Per Buyer'],
                ] as const
              ).map(([v, label]) => (
                <label key={v} className="flex items-center gap-1.5">
                  <input type="radio" name="view" className="accent-brand" checked={view === v} onChange={() => changeView(v)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          {/* 2. Kode order / buyer */}
          <Select
            label={view === 'ORDER' ? 'Kode order' : 'Buyer'}
            required
            placeholder={orders.loading ? 'Memuat...' : view === 'ORDER' ? 'Pilih kode order' : 'Pilih buyer'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            options={view === 'ORDER' ? orderOptions : buyerOptions}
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
            emptyMessage="Belum ada pengiriman."
          />

          {/* 5. Sisa kiriman per order */}
          {result.remaining.length > 0 && (
            <div className="space-y-2">
              {result.remaining.map((o) => (
                <div key={o.order_id} className="rounded-lg border-l-4 border-info bg-info-soft px-4 py-3 text-sm text-ink">
                  {o.remaining_qty > 0
                    ? `Sisa kiriman ${o.order_code}: ${formatNumber(o.remaining_qty)} pcs (${o.styles
                        .map((s) => `${s.item_code} ${s.color}`)
                        .join(', ')}).`
                    : `Order ${o.order_code} sudah terkirim seluruhnya.`}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
