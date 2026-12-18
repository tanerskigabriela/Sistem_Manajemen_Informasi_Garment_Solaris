import { useCallback, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../components/ui';
import { parseApiError } from '../../lib/http';

// Bantuan kecil yang dipakai semua halaman modul B.
// Warna memakai token tema milik A (brand, surface, line, ...), jadi ikut berubah
// otomatis saat A menyesuaikan tema dengan design system FSD Gambar 3.0.

// Judul layar + subjudul. KONTRAK 15.6 (revisi 6-7): kode layar (SCR-xx) tidak ditampilkan.
// Prop `code` tetap ada supaya pemanggil lama tidak perlu diubah, tetapi tidak dirender.
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  code?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

// Kotak bersudut tajam dengan strip judul abu muda (KONTRAK 15.6)
export function Card({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`border border-line bg-surface ${className}`}>
      {title && (
        <div className="border-b border-line bg-strip px-4 py-2.5">
          <h2 className="text-[13.5px] font-bold text-ink">{title}</h2>
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

// Tabel sederhana gaya mockup: header berwarna lembut, baris zebra,
// baris bisa diklik dan baris terpilih diberi garis di kiri.
export interface Col<T> {
  key: string;
  header: ReactNode;
  align?: 'left' | 'right' | 'center';
  render: (row: T, index: number) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  selectedKey,
  loading,
  error,
  onRetry,
  emptyMessage = 'Belum ada data untuk ditampilkan.',
  footer,
}: {
  columns: Col<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  footer?: ReactNode;
}) {
  if (error) return <Alert variant="danger" title="Gagal memuat data" message={error} onRetry={onRetry} />;

  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-strip">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap px-3 py-2.5 text-xs font-semibold text-ink ${align(c.align)}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-ink-muted">
                Memuat data...
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-ink-muted">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => {
              const key = rowKey(row);
              const selected = selectedKey === key;
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={[
                    'border-b border-line',
                    selected ? 'bg-brand-soft font-semibold' : i % 2 === 1 ? 'bg-surface-muted' : '',
                    onRowClick ? 'cursor-pointer hover:bg-brand-soft/60' : '',
                  ].join(' ')}
                >
                  {columns.map((c, ci) => (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap px-3 py-2.5 ${align(c.align)} ${ci === 0 && selected ? 'border-l-4 border-brand' : ''}`}
                    >
                      {c.render(row, i)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}

// Tab (SCR-08). Tab aktif: teks tebal dengan garis bawah hijau sage (KONTRAK 15.6)
export function PillTabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="mb-4 flex gap-6 border-b border-line" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`-mb-px border-b-2 px-1 py-2 text-sm ${
            value === t.key ? 'border-brand font-bold text-ink' : 'border-transparent font-semibold text-ink-muted hover:text-ink'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Tombol hijau "Setujui" (komponen Button milik A belum punya varian success)
export function SuccessButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="inline-flex items-center justify-center rounded-[3px] bg-success px-8 py-2 text-sm font-semibold text-surface hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </button>
  );
}

// Memuat data dan menyediakan 4 kondisi halaman: memuat, ada data, kosong, error (+ muat ulang)
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await run());
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [run]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}

export const today = () => new Date().toISOString().slice(0, 10);

// Warna style disimpan sebagai "Nama Warna (#RRGGBB)" atau "#RRGGBB" (revisi dosen 17/12).
// Data lama yang masih berupa nama warna (mis. "Navy") tetap ditampilkan sebagai teks.
export const isHexColor = (v: string | null | undefined): boolean => /^#[0-9A-Fa-f]{6}$/.test(v ?? '');

export const GARMENT_COLORS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Hitam', hex: '#000000' },
  { name: 'Putih', hex: '#FFFFFF' },
  { name: 'Broken White', hex: '#F5F5F0' },
  { name: 'Cream', hex: '#EFE5D5' },
  { name: 'Beige', hex: '#D8C7B2' },
  { name: 'Khaki', hex: '#C3B091' },
  { name: 'Mocca', hex: '#8B6F56' },
  { name: 'Cokelat Tua', hex: '#4B3621' },
  { name: 'Abu Muda', hex: '#C8CCD0' },
  { name: 'Abu Tua', hex: '#5A6068' },
  { name: 'Charcoal', hex: '#36393F' },
  { name: 'Maroon', hex: '#7A1F2B' },
  { name: 'Merah', hex: '#C62828' },
  { name: 'Terracotta', hex: '#B85D43' },
  { name: 'Coral', hex: '#E07A5F' },
  { name: 'Dusty Pink', hex: '#D4A5A5' },
  { name: 'Pink Muda', hex: '#F2C6DE' },
  { name: 'Fuchsia', hex: '#C2185B' },
  { name: 'Burgundy', hex: '#5C162E' },
  { name: 'Mustard', hex: '#C99A2E' },
  { name: 'Kuning', hex: '#E6C229' },
  { name: 'Sage', hex: '#8FA382' },
  { name: 'Mint', hex: '#A8D5BA' },
  { name: 'Olive', hex: '#556B2F' },
  { name: 'Hijau Army', hex: '#4B5320' },
  { name: 'Hijau Botol', hex: '#1B4D3E' },
  { name: 'Tosca', hex: '#2A9D8F' },
  { name: 'Biru Langit', hex: '#7FB3D5' },
  { name: 'Denim', hex: '#4A6FA5' },
  { name: 'Biru Benhur', hex: '#1D4ED8' },
  { name: 'Navy', hex: '#1B2A4A' },
  { name: 'Lilac', hex: '#B8A1D9' },
  { name: 'Ungu Tua', hex: '#4A235A' },
];

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function nearestColorName(hex: string): string {
  if (!isHexColor(hex)) return '';
  const [r1, g1, b1] = hexToRgb(hex);
  let best = GARMENT_COLORS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of GARMENT_COLORS) {
    const [r2, g2, b2] = hexToRgb(c.hex);
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const dist = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best.name;
}

export function findHexByColorName(name: string): string | null {
  const q = name.trim().toLowerCase();
  if (!q) return null;
  return GARMENT_COLORS.find((c) => c.name.toLowerCase() === q)?.hex ?? null;
}

export function formatStoredColor(hex: string, name: string): string {
  const cleanHex = hex.trim().toUpperCase();
  const cleanName = name.trim();
  return cleanName ? `${cleanName} (${cleanHex})` : cleanHex;
}

export function parseStoredColor(v: string | null | undefined): { hex: string | null; name: string | null } {
  const raw = (v ?? '').trim();
  if (!raw) return { hex: null, name: null };
  if (isHexColor(raw)) return { hex: raw.toUpperCase(), name: null };
  const match = raw.match(/^(.+?)\s*\((#[0-9A-Fa-f]{6})\)$/);
  if (match) return { name: match[1].trim(), hex: match[2].toUpperCase() };
  return { hex: null, name: raw };
}

export function ColorChip({ color }: { color: string | null | undefined }) {
  const { hex, name } = parseStoredColor(color);
  if (!hex) return <>{name ?? '—'}</>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-line-strong"
        // print-color-adjust supaya bulatan warna tetap tercetak di Konfirmasi Order dan Surat Jalan
        style={{ backgroundColor: hex, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
      />
      {name ? (
        <>
          <span>{name}</span>
          <span className="font-mono text-xs text-ink-muted">({hex})</span>
        </>
      ) : (
        <span className="font-mono text-xs">{hex}</span>
      )}
    </span>
  );
}

// Urutan ukuran yang umum supaya kolom ukuran tampil S, M, L, XL, ...
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export function sortSizes(sizes: string[]): string[] {
  return [...new Set(sizes)].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a);
    const ib = SIZE_ORDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b, 'id', { numeric: true });
  });
}

// Tautan "← Kembali" di atas halaman kedua (detail/form)
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-ink-muted hover:text-brand">
      ← {label}
    </Link>
  );
}
