import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Select } from '../../components/ui';
import { formatDate, formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { orderApi, type DashboardData } from '../../lib/api/order';
import { validateDateRange } from '../../lib/validation';
import { DataTable, PageHeader, today, useLoad, type Col } from './shared';

// SCR-14 Dashboard Pimpinan (FSD 2.14), halaman 1: filter, kartu ringkasan, dan tabel order.
// KONTRAK 15.5-15.6: tanpa grafik.
// Klik satu order untuk membuka halaman 2 (/dashboard/{id}, DashboardOrderPage) berisi progres per style.
// Filter, kartu, dan tabel dihitung dari baris yang sama, supaya angkanya selalu cocok.
// Filter disimpan di URL supaya tetap sama saat kembali dari halaman detail.

export type DashRow = DashboardData['orders'][number];

const FINAL = ['SELESAI', 'DITOLAK', 'DITARIK', 'DIBATALKAN'];
const ACTIVE = ['MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DALAM_PRODUKSI'];

// Sisa hari menuju deadline (negatif = lewat deadline)
function daysLeft(deadline: string) {
  const ms = new Date(`${deadline}T00:00:00`).getTime() - new Date(`${today()}T00:00:00`).getTime();
  const d = Math.round(ms / 86_400_000);
  return d < 0 ? <span className="font-semibold text-danger">Lewat {-d} hari</span> : `${d} hari`;
}

export function Flags({ r }: { r: Pick<DashRow, 'is_at_risk' | 'is_over_reject'> }) {
  if (!r.is_at_risk && !r.is_over_reject) return <span className="text-ink-subtle">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {r.is_at_risk && <Badge tone="danger">Berisiko Terlambat</Badge>}
      {r.is_over_reject && <Badge tone="warning">Melebihi Reject</Badge>}
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const dash = useLoad(() => orderApi.dashboard(), []);

  const filter = {
    buyer: params.get('buyer') ?? '',
    status: params.get('status') ?? 'AKTIF',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };
  const setFilter = (f: typeof filter) => {
    const next = new URLSearchParams();
    if (f.buyer) next.set('buyer', f.buyer);
    if (f.status !== 'AKTIF') next.set('status', f.status);
    if (f.from) next.set('from', f.from);
    if (f.to) next.set('to', f.to);
    setParams(next, { replace: true });
  };
  const dateError = validateDateRange(filter.from, filter.to);

  const all = useMemo(() => dash.data?.orders ?? [], [dash.data]);
  const buyers = useMemo(() => [...new Set(all.map((r) => r.buyer_name))].sort(), [all]);

  // 1-3. Filter buyer, status, periode deadline
  const rows = all.filter((r) => {
    if (filter.buyer && r.buyer_name !== filter.buyer) return false;
    if (filter.status === 'AKTIF' && FINAL.includes(r.status)) return false;
    if (filter.status && filter.status !== 'AKTIF' && r.status !== filter.status) return false;
    if (!dateError && filter.from && r.deadline < filter.from) return false;
    if (!dateError && filter.to && r.deadline > filter.to) return false;
    return true;
  });

  // 4. Kartu ringkasan
  const cards = [
    { label: 'Order aktif', value: rows.filter((r) => ACTIVE.includes(r.status)).length, color: 'text-ink' },
    { label: 'Berisiko terlambat', value: rows.filter((r) => r.is_at_risk).length, color: 'text-danger' },
    { label: 'Melebihi batas reject', value: rows.filter((r) => r.is_over_reject).length, color: 'text-warning' },
    { label: 'Sisa kiriman (pcs)', value: rows.reduce((a, r) => a + r.remaining_shipment, 0), color: 'text-ink' },
  ];

  const open = (r: DashRow) => navigate(`/dashboard/${r.order_id}`, { state: { from: `/dashboard${params.size ? `?${params}` : ''}` } });

  const columns: Col<DashRow>[] = [
    { key: 'kode', header: 'Kode Order', render: (r) => <span className="font-semibold">{r.order_code}</span> },
    { key: 'buyer', header: 'Buyer', render: (r) => r.buyer_name },
    { key: 'deadline', header: 'Deadline', render: (r) => formatDate(r.deadline) },
    { key: 'sisa_hari', header: 'Sisa hari', align: 'right', render: (r) => daysLeft(r.deadline) },
    { key: 'status', header: 'Status', render: (r) => <Badge status={r.status} /> },
    { key: 'selesai', header: '% selesai', align: 'right', render: (r) => formatPercent(r.completion_pct) },
    { key: 'waktu', header: '% waktu', align: 'right', render: (r) => formatPercent(r.time_pct) },
    { key: 'sisa', header: 'Sisa kiriman', align: 'right', render: (r) => formatNumber(r.remaining_shipment) },
    { key: 'tanda', header: 'Tanda', render: (r) => <Flags r={r} /> },
  ];

  return (
    <div>
      <PageHeader code="SCR-14" title="Dashboard" subtitle="Data diperbarui ≤ 1 menit setelah progres/QC disimpan" />

      <div className="mb-5 grid gap-4 md:grid-cols-[1fr_1fr_1.1fr]">
        <Select
          label="Buyer"
          value={filter.buyer}
          onChange={(e) => setFilter({ ...filter, buyer: e.target.value })}
          options={[{ value: '', label: 'Semua buyer' }, ...buyers.map((b) => ({ value: b, label: b }))]}
        />
        <Select
          label="Status"
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: e.target.value })}
          options={[
            { value: 'AKTIF', label: 'Semua status aktif' },
            { value: '', label: 'Semua status' },
            ...[...ACTIVE, ...FINAL].map((s) => ({ value: s, label: formatStatus(s) })),
          ]}
        />
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Periode deadline</p>
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Deadline dari"
              className="w-full border border-line-strong bg-surface px-3 py-2 text-sm"
              value={filter.from}
              onChange={(e) => setFilter({ ...filter, from: e.target.value })}
            />
            <span className="text-ink-muted">–</span>
            <input
              type="date"
              aria-label="Deadline sampai"
              className="w-full border border-line-strong bg-surface px-3 py-2 text-sm"
              value={filter.to}
              onChange={(e) => setFilter({ ...filter, to: e.target.value })}
            />
          </div>
          {dateError && <p className="mt-1 text-xs text-danger">{dateError}</p>}
        </div>
      </div>

      <div className="mb-5 grid border border-line bg-surface sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <div key={c.label} className={`px-5 py-3.5 ${i > 0 ? 'border-t border-line-table sm:border-t-0 sm:border-l' : ''}`}>
            <p className="text-[12.5px] text-ink-muted">{c.label}</p>
            <p className={`text-[22px] font-bold ${c.color}`}>{dash.loading ? '–' : formatNumber(c.value)}</p>
          </div>
        ))}
      </div>

      {/* 5. Tabel order */}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.order_id}
        onRowClick={open}
        loading={dash.loading}
        error={dash.error}
        onRetry={dash.reload}
        emptyMessage="Tidak ada order yang sesuai filter."
      />
      {!dash.loading && rows.length > 0 && <p className="mt-3 text-xs text-ink-muted">Klik salah satu order untuk melihat progres per style.</p>}
    </div>
  );
}
