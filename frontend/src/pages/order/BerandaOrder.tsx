import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { formatDate, formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { orderApi, type OrderSummary } from '../../lib/api/order';
import { produksiApi } from '../../lib/api/produksi';
import { today, useLoad } from './shared';

// Beranda Pimpinan dan Marketing (KONTRAK 15.4, mockup "Pimpinan — Beranda" dan "Marketing — Beranda").
// Dipanggil dari BerandaPage milik A sesuai role. Data dari endpoint yang sudah ada, tanpa endpoint baru.

const DAY = 86_400_000;

function greeting(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function longDate(): string {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
}

function ago(value?: string | null): string {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '';
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return 'Diajukan baru saja';
  if (hours < 24) return `Diajukan ${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Diajukan kemarin' : `Diajukan ${days} hari lalu`;
}

function Header() {
  const { user } = useAuth();
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-[24px] font-bold tracking-tight text-ink">
        {greeting()}, {user?.full_name}
      </h1>
      <span className="text-[13px] text-ink-muted">{longDate()}</span>
    </div>
  );
}

// Label kecil di kiri baris (Order, SPK, Berisiko, Reject)
function Tag({ tone, children }: { tone: 'note' | 'danger'; children: ReactNode }) {
  const cls = tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-note-bg text-note-ink';
  return <span className={`inline-block w-[84px] shrink-0 px-2 py-1 text-center text-[11.5px] font-bold ${cls}`}>{children}</span>;
}

function Row({ tag, title, sub, right }: { tag?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <li className="flex items-center gap-4 border-b border-line-table px-4 py-3 last:border-b-0">
      {tag}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-ink">{title}</p>
        {sub && <p className="text-[12.5px] text-ink-muted">{sub}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-3 text-[12.5px] text-ink-muted">{right}</div>}
    </li>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-5 text-[13px] text-ink-muted">{text}</p>;
}

function Loading() {
  return <p className="px-4 py-5 text-[13px] text-ink-muted">Memuat...</p>;
}

// ---------------------------------------------------------------------------
// PIMPINAN: Perlu keputusan Anda, Order di luar target, Deadline 30 hari ke depan
// ---------------------------------------------------------------------------
export function BerandaPimpinan() {
  const navigate = useNavigate();
  const orders = useLoad(() => orderApi.orders({ status: 'MENUNGGU_PERSETUJUAN', per_page: 5 }), []);
  const spk = useLoad(() => produksiApi.spkList({ status: 'MENUNGGU_PERSETUJUAN', per_page: 5 }), []);
  const dash = useLoad(() => orderApi.dashboard(), []);

  const pendingOrders = orders.data?.rows ?? [];
  const pendingSpk = spk.data?.rows ?? [];
  const pendingTotal = (orders.data?.meta?.total ?? pendingOrders.length) + (spk.data?.meta?.total ?? pendingSpk.length);

  const active = (dash.data?.orders ?? []).filter((o) => ['DISETUJUI', 'DALAM_PRODUKSI'].includes(o.status));
  const offTarget = active.filter((o) => o.is_at_risk || o.is_over_reject);
  const start = new Date(`${today()}T00:00:00`).getTime();
  const limit = start + 30 * DAY;
  // Order aktif yang sudah lewat deadline tetap ditampilkan (paling atas) dan diberi tanda merah
  const isOverdue = (deadline: string) => new Date(`${deadline}T00:00:00`).getTime() < start;
  const soon = active
    .filter((o) => new Date(`${o.deadline}T00:00:00`).getTime() <= limit)
    .sort((a, b) => a.deadline.localeCompare(b.deadline));

  return (
    <div>
      <Header />

      <Card title="Perlu keputusan Anda" count={pendingTotal} linkLabel="Buka Persetujuan →" linkTo="/persetujuan" className="mb-5">
        {orders.error || spk.error ? (
          <Alert className="m-4" variant="danger" message={orders.error ?? spk.error ?? ''} onRetry={() => { void orders.reload(); void spk.reload(); }} />
        ) : orders.loading || spk.loading ? (
          <Loading />
        ) : pendingOrders.length + pendingSpk.length === 0 ? (
          <Empty text="Tidak ada order atau SPK yang menunggu keputusan." />
        ) : (
          <ul>
            {pendingOrders.map((o) => (
              <Row
                key={o.order_id}
                tag={<Tag tone="note">Order</Tag>}
                title={`${o.order_code} · ${o.buyer_name}`}
                sub={`${o.style_count} style · ${formatNumber(o.total_qty)} pcs · deadline ${formatDate(o.deadline)}`}
                right={
                  <>
                    <span>{ago(o.created_at)}</span>
                    <Button size="sm" onClick={() => navigate(`/persetujuan/order/${o.order_id}`)}>
                      Tinjau
                    </Button>
                  </>
                }
              />
            ))}
            {pendingSpk.map((s) => (
              <Row
                key={s.spk_id}
                tag={<Tag tone="note">SPK</Tag>}
                title={`${s.spk_no} · ${s.item_code} ${s.color}`}
                sub={`Order ${s.order_code} · ${formatNumber(s.total_qty)} pcs · ${s.line_name}`}
                right={
                  <>
                    <span>{ago(s.created_at)}</span>
                    <Button size="sm" onClick={() => navigate('/persetujuan?tab=spk')}>
                      Tinjau
                    </Button>
                  </>
                }
              />
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Order di luar target" count={dash.loading ? undefined : offTarget.length} linkLabel="Buka Dashboard →" linkTo="/dashboard">
          {dash.error ? (
            <Alert className="m-4" variant="danger" message={dash.error} onRetry={dash.reload} />
          ) : dash.loading ? (
            <Loading />
          ) : offTarget.length === 0 ? (
            <Empty text="Semua order aktif sesuai target." />
          ) : (
            <ul>
              {offTarget.slice(0, 5).map((o) => (
                <Row
                  key={o.order_id}
                  tag={<Tag tone={o.is_at_risk ? 'danger' : 'note'}>{o.is_at_risk ? 'Berisiko' : 'Reject'}</Tag>}
                  title={
                    <Link to={`/dashboard/${o.order_id}`} className="hover:underline">
                      {o.order_code} · {o.is_at_risk ? 'Berisiko Terlambat' : 'Melebihi Batas Reject'}
                    </Link>
                  }
                  sub={
                    o.is_at_risk
                      ? `Selesai ${formatPercent(o.completion_pct)}, waktu berjalan ${formatPercent(o.time_pct)}. Deadline ${formatDate(o.deadline)}.`
                      : `Tidak lolos QC ${formatPercent(o.reject_pct)}.`
                  }
                />
              ))}
            </ul>
          )}
        </Card>

        <Card title="Deadline 30 hari ke depan" count={dash.loading ? undefined : soon.length}>
          {dash.error ? (
            <Alert className="m-4" variant="danger" message={dash.error} onRetry={dash.reload} />
          ) : dash.loading ? (
            <Loading />
          ) : soon.length === 0 ? (
            <Empty text="Tidak ada deadline dalam 30 hari ke depan." />
          ) : (
            <ul>
              {soon.slice(0, 5).map((o) => (
                <Row
                  key={o.order_id}
                  title={
                    <Link to={`/dashboard/${o.order_id}`} className="hover:underline">
                      {o.order_code}
                    </Link>
                  }
                  sub={o.buyer_name}
                  right={
                    isOverdue(o.deadline) ? (
                      <span>
                        <span className="font-semibold text-danger">Lewat deadline {formatDate(o.deadline)}</span> ·{' '}
                        {formatPercent(o.completion_pct)} selesai
                      </span>
                    ) : (
                      `${formatDate(o.deadline)} · ${formatPercent(o.completion_pct)} selesai`
                    )
                  }
                />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MARKETING: Menunggu persetujuan Pimpinan, Keputusan terbaru, Order dalam produksi
// ---------------------------------------------------------------------------
export function BerandaMarketing() {
  const navigate = useNavigate();
  const waiting = useLoad(() => orderApi.orders({ status: 'MENUNGGU_PERSETUJUAN', per_page: 5 }), []);
  const approved = useLoad(() => orderApi.orders({ status: 'DISETUJUI', per_page: 5 }), []);
  const rejected = useLoad(() => orderApi.orders({ status: 'DITOLAK', per_page: 5 }), []);
  const production = useLoad(() => orderApi.orders({ status: 'DALAM_PRODUKSI', per_page: 5 }), []);

  // Diurutkan dari waktu order dicatat (created_at), karena daftar order belum membawa waktu keputusan.
  // Kalau nanti perlu urut berdasarkan waktu keputusan, backend perlu menambah kolom decided_at
  // (waktu riwayat status DISETUJUI/DITOLAK terakhir) di GET /orders.
  const decided = [...(approved.data?.rows ?? []), ...(rejected.data?.rows ?? [])]
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .slice(0, 5);

  const list = (
    load: { loading: boolean; error: string | null; reload: () => Promise<void> },
    rows: OrderSummary[],
    empty: string,
    render: (o: OrderSummary) => ReactNode,
  ) =>
    load.error ? (
      <Alert className="m-4" variant="danger" message={load.error} onRetry={load.reload} />
    ) : load.loading ? (
      <Loading />
    ) : rows.length === 0 ? (
      <Empty text={empty} />
    ) : (
      <ul>{rows.map(render)}</ul>
    );

  const open = (o: OrderSummary) => navigate(`/order/${o.order_id}`);

  return (
    <div>
      <Header />

      <Card
        title="Menunggu persetujuan Pimpinan"
        count={waiting.data?.meta?.total ?? waiting.data?.rows.length}
        linkLabel="Buka Daftar Order →"
        linkTo="/order?status=MENUNGGU_PERSETUJUAN"
        className="mb-5"
      >
        {list(waiting, waiting.data?.rows ?? [], 'Tidak ada order yang menunggu persetujuan.', (o) => (
          <Row
            key={o.order_id}
            tag={<Tag tone="note">Menunggu</Tag>}
            title={`${o.order_code} · ${o.buyer_name}`}
            sub={`${o.style_count} style · ${formatNumber(o.total_qty)} pcs · deadline ${formatDate(o.deadline)}`}
            right={
              <>
                <span>{ago(o.created_at)}</span>
                <Button size="sm" variant="secondary" onClick={() => open(o)}>
                  Lihat
                </Button>
              </>
            }
          />
        ))}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Keputusan terbaru" count={approved.loading || rejected.loading ? undefined : decided.length}>
          {list(
            { loading: approved.loading || rejected.loading, error: approved.error ?? rejected.error, reload: async () => { await approved.reload(); await rejected.reload(); } },
            decided,
            'Belum ada order yang diputuskan.',
            (o) => (
              <Row
                key={o.order_id}
                tag={<Tag tone={o.status === 'DITOLAK' ? 'danger' : 'note'}>{formatStatus(o.status)}</Tag>}
                title={
                  <Link to={`/order/${o.order_id}`} className="hover:underline">
                    {o.order_code} · {o.buyer_name}
                  </Link>
                }
                sub={`${formatNumber(o.total_qty)} pcs · deadline ${formatDate(o.deadline)}`}
              />
            ),
          )}
        </Card>

        <Card
          title="Order dalam produksi"
          count={production.data?.meta?.total ?? production.data?.rows.length}
          linkLabel="Buka Daftar Order →"
          linkTo="/order?status=DALAM_PRODUKSI"
        >
          {list(production, production.data?.rows ?? [], 'Belum ada order dalam produksi.', (o) => (
            <Row
              key={o.order_id}
              title={
                <Link to={`/order/${o.order_id}`} className="hover:underline">
                  {o.order_code}
                </Link>
              }
              sub={o.buyer_name}
              right={`${formatDate(o.deadline)} · terkirim ${formatNumber(o.shipped_qty)}/${formatNumber(o.total_qty)} pcs`}
            />
          ))}
        </Card>
      </div>
    </div>
  );
}
