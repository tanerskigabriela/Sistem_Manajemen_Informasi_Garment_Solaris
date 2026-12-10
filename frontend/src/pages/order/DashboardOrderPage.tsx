import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Button } from '../../components/ui';
import { formatDate, formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { orderApi, type DashboardStyle } from '../../lib/api/order';
import { Flags } from './DashboardPage';
import { BackLink, Card, DataTable, PageHeader, useLoad } from './shared';

// SCR-14 Dashboard Pimpinan (FSD 2.14), halaman 2 (/dashboard/{id}): progres per style satu order.
// FSD 2.14 langkah 3-4: per style, persentase selesai tiap tahap (kumulatif / jumlah SPK disetujui),
// % selesai dan % waktu, ditandai Berisiko bila % selesai < % waktu.

const STAGE_CODES = ['CUTTING', 'SEWING', 'TRIMMING', 'FINISHING', 'IRONING', 'PACKING'] as const;

export default function DashboardOrderPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const from = (location.state as { from?: string } | null)?.from;
  const back = from?.startsWith('/dashboard') ? from : '/dashboard';

  const dash = useLoad(() => orderApi.dashboard(), []);
  const styles = useLoad(() => orderApi.dashboardStyles(id), [id]);
  const row = dash.data?.orders.find((r) => r.order_id === id);

  const stageCell = (d: DashboardStyle, code: string) => {
    const st = d.stages.find((x) => x.stage_code === code);
    if (!st) return <span className="text-ink-subtle">—</span>;
    return (
      <span title={`Selesai ${formatNumber(st.done)} dari ${formatNumber(st.spk_qty)} · sisa ${formatNumber(st.remaining)}${st.passed != null ? ` · lolos QC ${formatNumber(st.passed)}` : ''}`}>
        {formatPercent(st.done_pct)}
      </span>
    );
  };

  return (
    <div>
      <BackLink to={back} label="Dashboard" />
      <PageHeader
        code="SCR-14"
        title={row ? `Progres ${row.order_code}` : 'Progres Order'}
        subtitle="Rincian per style dan per tahap produksi"
        actions={
          row && ['DISETUJUI', 'DALAM_PRODUKSI', 'SELESAI'].includes(row.status) ? (
            <Button onClick={() => navigate(`/order/${id}/konfirmasi`)}>Konfirmasi Order</Button>
          ) : undefined
        }
      />

      {/* Ringkasan order terpilih */}
      {dash.loading ? (
        <p className="mb-5 text-sm text-ink-muted">Memuat ringkasan order...</p>
      ) : dash.error ? (
        <Alert className="mb-5" variant="danger" title="Gagal memuat data" message={dash.error} onRetry={dash.reload} />
      ) : !row ? (
        <Alert className="mb-5" variant="info" message="Order ini tidak tampil di dashboard (misalnya sudah ditolak atau ditarik)." />
      ) : (
        <Card className="mb-5">
          <div className="grid gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Buyer', row.buyer_name],
              ['Deadline', formatDate(row.deadline)],
              ['Status', <Badge key="s" status={row.status} />],
              ['% selesai / % waktu', `${formatPercent(row.completion_pct)} / ${formatPercent(row.time_pct)}`],
              ['Sisa kiriman', `${formatNumber(row.remaining_shipment)} pcs`],
              ['Tanda', <Flags key="f" r={row} />],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <p className="text-xs text-ink-muted">{label}</p>
                <div className="mt-1 font-semibold text-ink">{value}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 6. Rincian style */}
      <Card title="Progres per style">
        <DataTable
          columns={[
            { key: 'style', header: 'Style', render: (d: DashboardStyle) => <span title={`${d.buyer_style_name ?? d.item_name} (${d.color})`}>{d.item_code}</span> },
            ...STAGE_CODES.map((code) => ({
              key: code,
              header: formatStatus(code),
              align: 'right' as const,
              render: (d: DashboardStyle) => stageCell(d, code),
            })),
            { key: 'selesai', header: '% selesai', align: 'right', render: (d: DashboardStyle) => formatPercent(d.completion_pct) },
            {
              key: 'waktu',
              header: '% waktu',
              align: 'right',
              render: (d: DashboardStyle) => (d.time_pct == null ? <span className="text-ink-subtle" title="SPK belum disetujui">—</span> : formatPercent(d.time_pct)),
            },
            { key: 'reject', header: '% tidak lolos', align: 'right', render: (d: DashboardStyle) => formatPercent(d.reject_pct) },
            {
              key: 'tanda',
              header: 'Tanda',
              render: (d: DashboardStyle) => (
                <Flags r={{ is_at_risk: d.is_at_risk || (d.time_pct != null && d.completion_pct < d.time_pct), is_over_reject: d.is_over_reject }} />
              ),
            },
          ]}
          rows={styles.data ?? []}
          rowKey={(d) => d.order_detail_id}
          loading={styles.loading}
          error={styles.error}
          onRetry={styles.reload}
          emptyMessage="Order ini belum memiliki style."
        />
        <p className="mt-2 text-xs text-ink-muted">
          Persentase tahap = jumlah selesai ÷ jumlah SPK yang disetujui. Arahkan kursor ke angka untuk melihat jumlah, sisa, dan lolos QC.
        </p>
      </Card>
    </div>
  );
}
