import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Select } from '../../components/ui';
import { formatDate, formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { orderApi, type DashboardData } from '../../lib/api/order';
import { validateDateRange } from '../../lib/validation';
import { Card, DataTable, PageHeader, today, useLoad, type Col } from './shared';

// SCR-14 Dashboard Pimpinan (FSD 2.14), halaman 1: filter, kartu ringkasan, grafik, dan tabel order.
// Klik satu order untuk membuka halaman 2 (/dashboard/{id}, DashboardOrderPage) berisi progres per style.
// Filter, kartu, grafik, dan tabel dihitung dari baris yang sama, supaya angkanya selalu cocok.
// Filter disimpan di URL supaya tetap sama saat kembali dari halaman detail.

export type DashRow = DashboardData['orders'][number];

const FINAL = ['SELESAI', 'DITOLAK', 'DITARIK', 'DIBATALKAN'];
const ACTIVE = ['MENUNGGU_PERSETUJUAN', 'DISETUJUI', 'DALAM_PRODUKSI'];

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
    { label: 'Order aktif', value: rows.filter((r) => ACTIVE.includes(r.status)).length, color: 'border-l-info text-info' },
    { label: 'Berisiko terlambat', value: rows.filter((r) => r.is_at_risk).length, color: 'border-l-danger text-danger' },
    { label: 'Melebihi batas reject', value: rows.filter((r) => r.is_over_reject).length, color: 'border-l-warning text-warning' },
    { label: 'Sisa kiriman (pcs)', value: rows.reduce((a, r) => a + r.remaining_shipment, 0), color: 'border-l-ink text-ink' },
  ];

  const open = (r: DashRow) => navigate(`/dashboard/${r.order_id}`, { state: { from: `/dashboard${params.size ? `?${params}` : ''}` } });

  const columns: Col<DashRow>[] = [
    { key: 'kode', header: 'Kode Order', render: (r) => <span className="font-semibold">{r.order_code}</span> },
    { key: 'buyer', header: 'Buyer', render: (r) => r.buyer_name },
    { key: 'deadline', header: 'Deadline', render: (r) => formatDate(r.deadline) },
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
              className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm"
              value={filter.from}
              onChange={(e) => setFilter({ ...filter, from: e.target.value })}
            />
            <span className="text-ink-muted">–</span>
            <input
              type="date"
              aria-label="Deadline sampai"
              className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm"
              value={filter.to}
              onChange={(e) => setFilter({ ...filter, to: e.target.value })}
            />
          </div>
          {dateError && <p className="mt-1 text-xs text-danger">{dateError}</p>}
        </div>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-2xl border border-line border-l-4 bg-surface p-5 ${c.color.split(' ')[0]}`}>
            <p className="text-sm font-medium text-ink-muted">{c.label}</p>
            <p className={`mt-1 text-4xl font-bold ${c.color.split(' ')[1]}`}>{dash.loading ? '–' : formatNumber(c.value)}</p>
          </div>
        ))}
      </div>

      {/* Grafik: % selesai dibanding % waktu berjalan per order */}
      {!dash.loading && !dash.error && rows.length > 0 && (
        <div className="mb-5 space-y-5">
          <ConditionChart rows={rows} />
          <ProgressSection rows={rows} onOpen={open} />
        </div>
      )}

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

// Grafik batang berkelompok (SVG, tanpa library): per order dua batang, % selesai dan % waktu berjalan.
// Order yang % selesai-nya di bawah % waktu ditandai "Berisiko" (sama dengan kolom Tanda di tabel).
const C_DONE = 'var(--color-info)';
const C_TIME = 'var(--color-solar-amber)';
function useWidth() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w] as const;
}

// Batang dengan sudut atas membulat 4px, menempel di garis dasar
function bar(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function ProgressChart({ rows, onOpen, highlight }: { rows: DashRow[]; onOpen: (r: DashRow) => void; highlight?: string | null }) {
  const [ref, boxW] = useWidth();
  const [hover, setHover] = useState<number | null>(null);

  const yMax = Math.max(100, Math.ceil(Math.max(...rows.map((r) => Math.max(r.completion_pct, r.time_pct))) / 25) * 25);
  const ticks = Array.from({ length: yMax / 25 + 1 }, (_, i) => i * 25);
  const m = { top: 12, right: 12, bottom: 34, left: 44 };
  const H = 260;
  const groupW = 84;
  const W = Math.max(boxW, m.left + m.right + rows.length * groupW);
  const plotW = W - m.left - m.right;
  const plotH = H - m.top - m.bottom;
  const step = plotW / rows.length;
  const bw = Math.min(22, step / 3);
  const y = (v: number) => m.top + plotH - (Math.max(0, v) / yMax) * plotH;

  const h = hover != null ? rows[hover] : null;
  const hx = hover != null ? m.left + step * hover + step / 2 : 0;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-5 text-xs text-ink-muted">
        <span className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: C_DONE }} /> % selesai
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-sm" style={{ background: C_TIME }} /> % waktu berjalan (SPK disetujui s.d. deadline)
        </span>
      </div>

      <div ref={ref} className="relative overflow-x-auto">
        <svg width={W} height={H} role="img" aria-label="Grafik % selesai dan % waktu berjalan per order" className="block">
          {/* Garis bantu dan sumbu Y */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-ink-muted)">
                {t}%
              </text>
            </g>
          ))}
          {/* Garis 100% = deadline */}
          {yMax > 100 && <line x1={m.left} x2={W - m.right} y1={y(100)} y2={y(100)} stroke="var(--color-ink-subtle)" />}

          {rows.map((r, i) => {
            const cx = m.left + step * i + step / 2;
            return (
              <g key={r.order_id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onOpen(r)} className="cursor-pointer">
                {/* Area sentuh selebar kelompok */}
                <rect x={cx - step / 2} y={m.top} width={step} height={plotH} fill={hover === i || (hover == null && highlight === r.order_id) ? 'var(--color-surface-muted)' : 'transparent'} />
                <path d={bar(cx - bw - 1, y(r.completion_pct), bw, y(0) - y(r.completion_pct))} style={{ fill: C_DONE }} />
                <path d={bar(cx + 1, y(r.time_pct), bw, y(0) - y(r.time_pct))} style={{ fill: C_TIME }} />
                <text x={cx} y={H - m.bottom + 16} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--color-ink)">
                  {r.order_code.replace(/^ORD-/, '')}
                </text>
                {r.is_at_risk && (
                  <text x={cx} y={H - m.bottom + 29} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--color-danger)">
                    ▲ Berisiko
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Tooltip */}
        {h && (
          <div
            className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md"
            style={{ left: Math.min(Math.max(hx, 90), W - 90) }}
          >
            <p className="font-semibold text-ink">{h.order_code}</p>
            <p className="text-ink-muted">{h.buyer_name}</p>
            <p className="mt-1 text-ink">Selesai {formatPercent(h.completion_pct)}</p>
            <p className="text-ink">Waktu {formatPercent(h.time_pct)}</p>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Label di bawah batang = kode order tanpa awalan "ORD-". Arahkan kursor ke batang untuk melihat angkanya, klik untuk membuka progres per style. Waktu di atas 100% berarti deadline sudah lewat.
      </p>
    </>
  );
}

// Bagian grafik progres: default 10 order aktif paling tertinggal (selisih % waktu − % selesai terbesar).
// Order aktif lain dapat ditambahkan lewat dropdown; order yang sudah tampil tetap ada di dropdown.
const TOP_N = 10;
function ProgressSection({ rows, onOpen }: { rows: DashRow[]; onOpen: (r: DashRow) => void }) {
  const [extra, setExtra] = useState<string[]>([]);
  const [highlight, setHighlight] = useState<string | null>(null);

  // Hanya order yang produksinya berjalan; order Menunggu Persetujuan belum punya progres
  const active = rows.filter((r) => r.status === 'DISETUJUI' || r.status === 'DALAM_PRODUKSI');
  const top = [...active].sort((a, b) => b.time_pct - b.completion_pct - (a.time_pct - a.completion_pct)).slice(0, TOP_N);
  const topIds = new Set(top.map((r) => r.order_id));
  const extraRows = extra.map((id) => active.find((r) => r.order_id === id)).filter((r): r is DashRow => Boolean(r) && !topIds.has(r!.order_id));
  const shown = [...top, ...extraRows];
  const shownIds = new Set(shown.map((r) => r.order_id));

  function pick(id: string) {
    if (!id) return;
    if (!shownIds.has(id)) setExtra((x) => [...x, id]);
    setHighlight(id);
  }

  return (
    <Card title={active.length > TOP_N ? `${TOP_N} order paling tertinggal` : 'Progres dibanding waktu berjalan'}>
      {active.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">Tidak ada order Disetujui atau Dalam Produksi pada filter ini.</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <OrderPicker rows={active} shownIds={shownIds} onPick={pick} />
            {extraRows.map((r) => (
              <span key={r.order_id} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-muted px-3 py-1 text-xs font-semibold text-ink">
                {r.order_code}
                <button type="button" aria-label={`Hapus ${r.order_code} dari grafik`} className="text-ink-subtle hover:text-danger" onClick={() => setExtra((x) => x.filter((id) => id !== r.order_id))}>
                  ×
                </button>
              </span>
            ))}
            {extraRows.length > 0 && (
              <button type="button" className="text-xs font-semibold text-ink-muted underline hover:text-brand" onClick={() => setExtra([])}>
                Kembali ke {TOP_N} teratas
              </button>
            )}
          </div>
          <p className="-mt-2 mb-3 text-xs text-ink-muted">Pilihan berisi order Disetujui dan Dalam Produksi. Order yang sudah tampil diberi tanda "sudah di grafik".</p>
          <ProgressChart rows={shown} onOpen={onOpen} highlight={highlight} />
        </>
      )}
    </Card>
  );
}

// Grafik jumlah order per kondisi (dari baris yang sama dengan tabel).
// Kondisi jadwal (Aman / Berisiko / Lewat deadline) hanya untuk order Disetujui atau Dalam Produksi.
function ConditionChart({ rows }: { rows: DashRow[] }) {
  const now = today();
  const running = rows.filter((r) => r.status === 'DISETUJUI' || r.status === 'DALAM_PRODUKSI');
  const groups = [
    { label: 'Menunggu persetujuan', color: 'var(--color-neutral-ink)', n: rows.filter((r) => r.status === 'MENUNGGU_PERSETUJUAN').length },
    { label: 'Aman (sesuai jadwal)', color: 'var(--color-success)', n: running.filter((r) => !r.is_at_risk && r.deadline >= now).length },
    { label: 'Berisiko terlambat', color: 'var(--color-danger)', n: running.filter((r) => r.is_at_risk && r.deadline >= now).length },
    { label: 'Lewat deadline', color: 'var(--color-ink)', n: running.filter((r) => r.deadline < now).length },
    { label: 'Melebihi batas reject', color: 'var(--color-warning)', n: rows.filter((r) => r.is_over_reject).length },
    { label: 'Sudah final (selesai, ditolak, ditarik, dibatalkan)', color: 'var(--color-ink-subtle)', n: rows.filter((r) => FINAL.includes(r.status)).length },
  ].filter((g, i) => i < 5 || g.n > 0);
  const max = Math.max(1, ...groups.map((g) => g.n));

  return (
    <Card title="Kondisi order">
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <div key={g.label}>
            <div className="mb-1 flex justify-between gap-2 text-xs">
              <span className="text-ink-muted">{g.label}</span>
              <span className="font-semibold text-ink">{formatNumber(g.n)}</span>
            </div>
            <div className="h-3 rounded bg-surface-muted">
              <div className="h-3 rounded" style={{ width: `${(g.n / max) * 100}%`, background: g.color }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-ink-muted">
        Jumlah order sesuai filter di atas. Satu order dapat terhitung di "Melebihi batas reject" sekaligus di salah satu kelompok jadwal.
      </p>
    </Card>
  );
}

// Dropdown dengan kotak cari: daftar hanya muncul saat diklik/diketik, tingginya dibatasi (bisa digulir),
// dan menyaring order berdasarkan kode atau nama buyer.
const PICKER_LIMIT = 50;
function OrderPicker({ rows, shownIds, onPick }: { rows: DashRow[]; shownIds: Set<string>; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const key = q.trim().toLowerCase();
  const matches = [...rows]
    .sort((a, b) => a.order_code.localeCompare(b.order_code))
    .filter((r) => !key || r.order_code.toLowerCase().includes(key) || r.buyer_name.toLowerCase().includes(key));
  const list = matches.slice(0, PICKER_LIMIT);

  function choose(r: DashRow) {
    onPick(r.order_id);
    setQ('');
    setOpen(false);
  }

  return (
    <div className="relative w-full sm:w-96">
      <label htmlFor="order-picker" className="mb-1.5 block text-sm font-medium text-ink">
        Tambah order ke grafik
      </label>
      <div className="relative">
        <input
          id="order-picker"
          role="combobox"
          aria-expanded={open}
          aria-controls="order-picker-list"
          autoComplete="off"
          placeholder="Ketik kode order atau nama buyer"
          className="w-full rounded-lg border border-line-strong bg-surface py-2 pl-3 pr-9 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, list.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && open && list[active]) {
              e.preventDefault();
              choose(list[active]);
            } else if (e.key === 'Escape') setOpen(false);
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Buka daftar order"
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-muted"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((o) => !o);
            document.getElementById('order-picker')?.focus();
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={open ? 'rotate-180' : ''}>
            <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {open && (
        <ul
          id="order-picker-list"
          role="listbox"
          className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface py-1 text-sm shadow-lg"
        >
          {list.length === 0 ? (
            <li className="px-3 py-2 text-ink-muted">Order tidak ditemukan.</li>
          ) : (
            list.map((r, i) => (
              <li
                key={r.order_id}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(r);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 ${i === active ? 'bg-brand-soft' : ''}`}
              >
                <span className="truncate">
                  <span className="font-semibold text-ink">{r.order_code}</span>
                  <span className="text-ink-muted"> · {r.buyer_name}</span>
                </span>
                {shownIds.has(r.order_id) && <span className="shrink-0 text-xs text-ink-subtle">sudah di grafik</span>}
              </li>
            ))
          )}
          {matches.length > PICKER_LIMIT && (
            <li className="border-t border-line px-3 py-2 text-xs text-ink-muted">
              {formatNumber(matches.length - PICKER_LIMIT)} order lain tidak ditampilkan. Ketik untuk mempersempit.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
