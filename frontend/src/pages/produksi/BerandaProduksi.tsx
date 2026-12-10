import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { orderApi, type OrderSummary } from '../../lib/api/order';
import { produksiApi, type SpkRow } from '../../lib/api/produksi';
import { formatDate, formatNumber } from '../../lib/format';
import { today, useLoad } from '../order/shared';

// Beranda PPIC, Supervisor, dan QC (KONTRAK 15.4, mockup "PPIC — Beranda", "Supervisor — Beranda",
// "Quality Control — Beranda"). Dipanggil dari BerandaPage milik A sesuai role.
// Data dari endpoint yang sudah ada (GET /orders, GET /spk), tanpa endpoint baru.

const DAY = 86_400_000;
/** Order final: SPK-nya tidak boleh dicatat progres/QC lagi (RB-23). */
const FINAL_ORDER = ['DIBATALKAN', 'DITOLAK', 'DITARIK'];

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

function startOfToday(): number {
  return new Date(`${today()}T00:00:00`).getTime();
}

function daysUntil(date: string): number {
  return Math.round((new Date(`${date.slice(0, 10)}T00:00:00`).getTime() - startOfToday()) / DAY);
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

type Tone = 'ok' | 'wait' | 'risk' | 'info';
const TONE: Record<Tone, string> = {
  ok: 'bg-success-soft text-success',
  wait: 'bg-warning-soft text-warning',
  risk: 'bg-danger-soft text-danger',
  info: 'bg-note-bg text-note-ink',
};

function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-block min-w-[72px] shrink-0 px-2 py-1 text-center text-[11.5px] font-bold ${TONE[tone]}`}>{children}</span>;
}

function Row({ tag, title, sub, meta, action }: { tag?: ReactNode; title: ReactNode; sub?: ReactNode; meta?: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-4 border-b border-line-table px-4 py-3 last:border-b-0">
      {tag}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-ink">{title}</p>
        {sub && <p className="text-[12.5px] text-ink-muted">{sub}</p>}
      </div>
      {meta && <span className="shrink-0 text-right text-[12.5px] text-ink-muted">{meta}</span>}
      {action}
    </li>
  );
}

interface LoadState {
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Isi kartu dengan 4 kondisi: error, memuat, kosong, ada data. */
function CardBody<T>({ load, rows, empty, render }: { load: LoadState; rows: T[]; empty: string; render: (row: T) => ReactNode }) {
  if (load.error) return <Alert className="m-4" variant="danger" message={load.error} onRetry={load.reload} />;
  if (load.loading) return <p className="px-4 py-5 text-[13px] text-ink-muted">Memuat...</p>;
  if (rows.length === 0) return <p className="px-4 py-5 text-[13px] text-ink-muted">{empty}</p>;
  return <ul>{rows.map(render)}</ul>;
}

const spkTitle = (s: SpkRow) => `${s.spk_no} · ${s.item_code} ${s.color}`;

// ---------------------------------------------------------------------------
// PPIC: Order disetujui (Buat SPK), SPK perlu tindak lanjut, Order dalam produksi (Kirim)
// ---------------------------------------------------------------------------
export function BerandaPPIC() {
  const navigate = useNavigate();
  const approved = useLoad(() => orderApi.orders({ status: 'DISETUJUI', per_page: 5 }), []);
  const production = useLoad(() => orderApi.orders({ status: 'DALAM_PRODUKSI', per_page: 5 }), []);
  const spk = useLoad(() => produksiApi.spkList(), []);

  // SPK menunggu, dan SPK ditolak yang stylenya belum diajukan ulang (belum ada SPK aktif) serta ordernya belum final
  const allSpk = spk.data?.rows ?? [];
  const activeStyles = new Set(
    allSpk.filter((s) => s.status === 'MENUNGGU_PERSETUJUAN' || s.status === 'DISETUJUI').map((s) => s.order_detail_id),
  );
  const followUp = allSpk.filter(
    (s) =>
      s.status === 'MENUNGGU_PERSETUJUAN' ||
      (s.status === 'DITOLAK' && !activeStyles.has(s.order_detail_id) && !FINAL_ORDER.includes(s.order_status)),
  );

  const orderSub = (o: OrderSummary) => `${o.style_count} style · ${formatNumber(o.total_qty)} pcs · deadline ${formatDate(o.deadline)}`;

  return (
    <div>
      <Header />

      <Card
        title="Order disetujui — siapkan bahan & SPK"
        count={approved.data?.meta?.total ?? approved.data?.rows.length}
        linkLabel="Daftar Order →"
        linkTo="/order?status=DISETUJUI"
        className="mb-5"
      >
        <CardBody
          load={approved}
          rows={approved.data?.rows ?? []}
          empty="Tidak ada order disetujui yang menunggu SPK."
          render={(o) => (
            <Row
              key={o.order_id}
              tag={<Tag tone="ok">Disetujui</Tag>}
              title={`${o.order_code} · ${o.buyer_name}`}
              sub={orderSub(o)}
              action={
                <Button size="sm" onClick={() => navigate(`/spk?order=${o.order_id}`)}>
                  Buat SPK
                </Button>
              }
            />
          )}
        />
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="SPK perlu tindak lanjut" count={spk.loading ? undefined : followUp.length} linkLabel="Buka SPK →" linkTo="/spk">
          <CardBody
            load={spk}
            rows={followUp.slice(0, 5)}
            empty="Tidak ada SPK yang menunggu atau perlu diajukan ulang."
            render={(s) => (
              <Row
                key={s.spk_id}
                tag={s.status === 'DITOLAK' ? <Tag tone="risk">Ditolak</Tag> : <Tag tone="wait">Menunggu</Tag>}
                title={spkTitle(s)}
                sub={s.status === 'DITOLAK' ? 'Ditolak — perlu diajukan ulang' : 'Menunggu persetujuan Pimpinan'}
              />
            )}
          />
        </Card>

        <Card
          title="Order dalam produksi"
          count={production.data?.meta?.total ?? production.data?.rows.length}
          linkLabel="Pengiriman →"
          linkTo="/pengiriman"
        >
          <CardBody
            load={production}
            rows={production.data?.rows ?? []}
            empty="Belum ada order dalam produksi."
            render={(o) => (
              <Row
                key={o.order_id}
                title={o.order_code}
                sub={`${o.buyer_name} · deadline ${formatDate(o.deadline)}`}
                action={
                  <Button size="sm" onClick={() => navigate(`/pengiriman?order=${o.order_id}`)}>
                    Kirim
                  </Button>
                }
              />
            )}
          />
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// SUPERVISOR dan QC: SPK aktif (Catat progres / Input hasil QC), Target 14 hari, SPK baru disetujui
// ---------------------------------------------------------------------------
function BerandaSpkAktif({ mode }: { mode: 'SPV' | 'QC' }) {
  const navigate = useNavigate();
  const spk = useLoad(() => produksiApi.spkList({ status: 'DISETUJUI' }), []);

  // SPK dari order yang sudah final tidak bisa dicatat lagi (RB-23), jadi tidak ditampilkan
  const active = (spk.data?.rows ?? [])
    .filter((s) => !FINAL_ORDER.includes(s.order_status) && s.order_status !== 'SELESAI')
    .sort((a, b) => a.target_date.localeCompare(b.target_date));
  const dueSoon = active.filter((s) => daysUntil(s.target_date) <= 14);
  const recent = [...active]
    .filter((s) => s.approved_at && Date.now() - new Date(s.approved_at).getTime() <= 7 * DAY)
    .sort((a, b) => (b.approved_at ?? '').localeCompare(a.approved_at ?? ''));

  const isSpv = mode === 'SPV';
  const dueText = (s: SpkRow) => {
    const n = daysUntil(s.target_date);
    if (n < 0) return <span className="font-semibold text-danger">{formatDate(s.target_date)} · lewat {-n} hari</span>;
    return `${formatDate(s.target_date)} · ${n === 0 ? 'hari ini' : `${n} hari lagi`}`;
  };

  return (
    <div>
      <Header />

      <Card
        title={isSpv ? 'SPK aktif — catat progres hari ini' : 'SPK aktif — input hasil pemeriksaan'}
        count={spk.loading ? undefined : active.length}
        linkLabel="SPK Disetujui →"
        linkTo="/spk"
        className="mb-5"
      >
        <CardBody
          load={spk}
          rows={active}
          empty="Belum ada SPK aktif."
          render={(s) => (
            <Row
              key={s.spk_id}
              tag={<Tag tone="info">{s.line_name}</Tag>}
              title={spkTitle(s)}
              sub={`${s.order_code} · ${formatNumber(s.total_qty)} pcs · ${s.line_name}`}
              meta={`Target ${formatDate(s.target_date)}`}
              action={
                <Button size="sm" onClick={() => navigate(isSpv ? `/progres?spk=${s.spk_id}` : `/qc?spk=${s.spk_id}`)}>
                  {isSpv ? 'Catat progres' : 'Input hasil QC'}
                </Button>
              }
            />
          )}
        />
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title="Target selesai 14 hari ke depan" count={spk.loading ? undefined : dueSoon.length}>
          <CardBody
            load={spk}
            rows={dueSoon}
            empty="Tidak ada SPK dengan target selesai dalam 14 hari ke depan."
            render={(s) => <Row key={s.spk_id} title={s.spk_no} sub={`${s.order_code} · ${s.line_name}`} meta={dueText(s)} />}
          />
        </Card>

        <Card title="SPK baru disetujui" count={spk.loading ? undefined : recent.length} linkLabel="SPK Disetujui →" linkTo="/spk">
          <CardBody
            load={spk}
            rows={recent.slice(0, 5)}
            empty="Tidak ada SPK yang disetujui dalam 7 hari terakhir."
            render={(s) => (
              <Row
                key={s.spk_id}
                tag={<Tag tone="ok">Baru</Tag>}
                title={<Link to="/spk" className="hover:underline">{spkTitle(s)}</Link>}
                sub={`Disetujui Pimpinan ${formatDate(s.approved_at)}`}
              />
            )}
          />
        </Card>
      </div>
    </div>
  );
}

export function BerandaSupervisor() {
  return <BerandaSpkAktif mode="SPV" />;
}

export function BerandaQC() {
  return <BerandaSpkAktif mode="QC" />;
}
