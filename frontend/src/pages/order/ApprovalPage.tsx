import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { orderApi, type OrderSummary } from '../../lib/api/order';
import { Card, DataTable, PageHeader, PillTabs, useLoad } from './shared';

// SCR-08 Persetujuan (FSD 2.6, mockup Gambar 3.8). Hanya Pimpinan.
// Tab "Order" milik B: halaman 1 daftar order menunggu persetujuan; klik order membuka
// halaman 2 (/persetujuan/order/{id}, ApprovalDetailPage) untuk Setujui / Tolak.
// Tab "SPK" diisi C lewat prop spkTab (dan spkCount untuk angka di tab).

export default function ApprovalPage({ spkTab, spkCount }: { spkTab?: ReactNode; spkCount?: number }) {
  // ?tab=spk dipakai tombol Tinjau di Beranda Pimpinan untuk langsung membuka tab SPK
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'order' | 'spk'>(params.get('tab') === 'spk' ? 'spk' : 'order');
  const navigate = useNavigate();
  const location = useLocation();
  const flash = (location.state as { flash?: string } | null)?.flash ?? null;
  const list = useLoad(() => orderApi.orders({ status: 'MENUNGGU_PERSETUJUAN', per_page: 100 }), []);
  const rows = list.data?.rows ?? [];

  return (
    <div>
      <PageHeader code="SCR-08" title="Persetujuan" subtitle="Hanya Pimpinan yang dapat menyetujui atau menolak" />

      {/* 1. Tab */}
      <PillTabs
        tabs={[
          { key: 'order', label: `Order (${list.loading ? '…' : rows.length})` },
          { key: 'spk', label: spkCount === undefined ? 'SPK' : `SPK (${spkCount})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'spk' ? (
        spkTab ?? <Alert variant="info" message="Bagian persetujuan SPK sedang disiapkan oleh modul Produksi." />
      ) : (
        <>
          {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => navigate(location.pathname, { replace: true })} />}
          {/* 2. Daftar order menunggu persetujuan (klik untuk memberi keputusan) */}
          <Card>
            <DataTable
              columns={[
                { key: 'kode', header: 'Kode Order', render: (o: OrderSummary) => <span className="font-semibold">{o.order_code}</span> },
                { key: 'buyer', header: 'Buyer', render: (o: OrderSummary) => `${o.buyer_name} (${o.buyer_code})` },
                { key: 'tanggal', header: 'Tanggal Order', render: (o: OrderSummary) => formatDate(o.order_date) },
                { key: 'deadline', header: 'Deadline', render: (o: OrderSummary) => formatDate(o.deadline) },
                { key: 'style', header: 'Jumlah style', align: 'right', render: (o: OrderSummary) => formatNumber(o.style_count) },
              ]}
              rows={rows}
              rowKey={(o) => o.order_id}
              onRowClick={(o) => navigate(`/persetujuan/order/${o.order_id}`)}
              loading={list.loading}
              error={list.error}
              onRetry={list.reload}
              emptyMessage="Tidak ada order yang menunggu persetujuan."
            />
            {rows.length > 0 && <p className="mt-3 text-xs text-ink-muted">Klik salah satu order untuk melihat detail dan memberi keputusan.</p>}
          </Card>
        </>
      )}
    </div>
  );
}
