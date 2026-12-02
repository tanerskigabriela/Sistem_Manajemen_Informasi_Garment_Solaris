import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, Select } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { formatDate, formatNumber, formatStatus } from '../../lib/format';
import { orderApi, type OrderSummary } from '../../lib/api/order';
import { Card, DataTable, PageHeader, useLoad, type Col } from './shared';

// SCR-06 Daftar dan Detail Order (FSD 2.7/2.25), halaman 1: Daftar Order.
// Klik satu order untuk membuka halaman detail (/order/{id}).
// Filter disimpan di URL (?buyer_id=&status=&page=) supaya tetap sama saat kembali dari detail.

const STATUSES = ['MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DALAM_PRODUKSI', 'SELESAI', 'DITOLAK', 'DITARIK', 'DIBATALKAN'];

export default function OrderListPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const role = user?.role_code;
  // GET /buyers hanya untuk MARKETING dan PIMPINAN, role lain tidak diberi filter buyer
  const canFilterBuyer = role === 'MARKETING' || role === 'PIMPINAN';

  const filter = { buyer_id: params.get('buyer_id') ?? '', status: params.get('status') ?? '', page: Number(params.get('page') ?? 1) || 1 };
  const setFilter = (f: typeof filter) => {
    const next = new URLSearchParams();
    if (f.buyer_id) next.set('buyer_id', f.buyer_id);
    if (f.status) next.set('status', f.status);
    if (f.page > 1) next.set('page', String(f.page));
    setParams(next, { replace: true });
  };

  const list = useLoad(() => orderApi.orders(filter), [filter.buyer_id, filter.status, filter.page]);
  const buyers = useLoad(
    () => (canFilterBuyer ? orderApi.buyers({ per_page: 100 }) : Promise.resolve({ rows: [] })),
    [canFilterBuyer],
  );
  const flash = (location.state as { flash?: string } | null)?.flash ?? null;

  const columns: Col<OrderSummary>[] = [
    { key: 'order_code', header: 'Kode Order', render: (o) => <span className="font-semibold">{o.order_code}</span> },
    { key: 'buyer', header: 'Buyer', render: (o) => `${o.buyer_name} (${o.buyer_code})` },
    { key: 'order_date', header: 'Tanggal Order', render: (o) => formatDate(o.order_date) },
    { key: 'deadline', header: 'Deadline', render: (o) => formatDate(o.deadline) },
    { key: 'style', header: 'Jumlah style', align: 'right', render: (o) => formatNumber(o.style_count) },
    { key: 'status', header: 'Status', render: (o) => <Badge status={o.status} /> },
  ];

  return (
    <div>
      <PageHeader
        code="SCR-06"
        title="Daftar Order"
        subtitle="Klik salah satu order untuk melihat detail dan riwayat statusnya"
        actions={role === 'MARKETING' && <Button onClick={() => navigate('/order/baru')}>+ Order Baru</Button>}
      />

      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => navigate(location.pathname + location.search, { replace: true })} />}

      <Card>
        {/* 1. Filter */}
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
          {canFilterBuyer && (
            <Select
              label="Buyer"
              value={filter.buyer_id}
              onChange={(e) => setFilter({ ...filter, buyer_id: e.target.value, page: 1 })}
              options={[{ value: '', label: 'Semua' }, ...(buyers.data?.rows ?? []).map((b) => ({ value: b.id, label: `${b.buyer_name} (${b.buyer_code})` }))]}
            />
          )}
          <Select
            label="Status"
            value={filter.status}
            onChange={(e) => setFilter({ ...filter, status: e.target.value, page: 1 })}
            options={[{ value: '', label: 'Semua' }, ...STATUSES.map((s) => ({ value: s, label: formatStatus(s) }))]}
          />
        </div>

        {/* 2. Daftar order */}
        <DataTable
          columns={columns}
          rows={list.data?.rows ?? []}
          rowKey={(o) => o.order_id}
          onRowClick={(o) => navigate(`/order/${o.order_id}`, { state: { from: location.pathname + location.search } })}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          emptyMessage="Belum ada order yang sesuai filter."
        />
        {list.data?.meta && list.data.meta.last_page > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 text-xs text-ink-muted">
            <Button size="sm" variant="secondary" disabled={filter.page <= 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>
              Sebelumnya
            </Button>
            Halaman {filter.page} dari {list.data.meta.last_page}
            <Button
              size="sm"
              variant="secondary"
              disabled={filter.page >= list.data.meta.last_page}
              onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
            >
              Berikutnya
            </Button>
          </div>
        )}

        {/* 9. Catatan order final */}
        <div className="mt-5 rounded-lg border-l-4 border-warning bg-warning-soft px-4 py-3 text-xs text-ink">
          Order Ditolak dan Ditarik bersifat final: hanya dapat dilihat. Untuk mengajukan ulang, catat order baru.
        </div>
      </Card>
    </div>
  );
}
