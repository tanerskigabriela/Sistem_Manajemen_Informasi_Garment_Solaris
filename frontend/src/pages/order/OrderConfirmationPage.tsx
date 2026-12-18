import { Link, useParams } from 'react-router-dom';
import logoSolaris from '../../assets/logo-solaris.png';
import { COMPANY } from '../../lib/company';
import { Alert, Badge, Button, PageHeader } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrency, formatDate, formatDateTime, formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { orderApi, type OrderConfirmation } from '../../lib/api/order';
import { ColorChip, sortSizes, useLoad } from './shared';

// SCR-27 Konfirmasi Order (KONTRAK 15.7, K-16). Dokumen satu halaman A4 untuk buyer:
// dicetak / disimpan PDF lewat window.print(), lalu dikirim lewat tautan WhatsApp click to chat.
// PDF dilampirkan manual oleh pengguna, karena tautan wa.me tidak bisa membawa file.

// KONTRAK 15.7 nomor 3: isi pesan otomatis
function buildMessage(c: OrderConfirmation, senderName: string): string {
  const po = c.buyer_po_no ? ` untuk PO ${c.buyer_po_no}` : '';
  return (
    `Yth. ${c.buyer.contact_name} (${c.buyer.buyer_name}), berikut Konfirmasi Order ${c.order_code}${po} ` +
    `dari ${COMPANY.name}: ${c.styles.length} style, total ${formatNumber(c.total_qty)} pcs, ` +
    `nilai order ${c.currency} ${formatNumber(c.total_value)}, deadline ${formatDate(c.deadline)}. ` +
    `Dokumen PDF kami lampirkan setelah pesan ini. Mohon dicek dan dibalas bila ada yang tidak sesuai. ` +
    `Terima kasih. — ${senderName}`
  );
}

// Nomor tampilan: +62 812-3456-7890 (hanya untuk dibaca, tautan memakai angka saja)
function prettyNumber(digits: string): string {
  if (!digits.startsWith('62')) return `+${digits}`;
  const rest = digits.slice(2);
  return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`.replace(/-$/, '');
}

// Nama file PDF bawaan Chrome diambil dari document.title saat dialog cetak dibuka,
// jadi judul diganti sementara menjadi kode order lalu dikembalikan setelah dialog ditutup.
function printAsFile(fileName: string) {
  const original = document.title;
  const restore = () => {
    document.title = original;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  document.title = fileName;
  window.print();
}

export default function OrderConfirmationPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const conf = useLoad(() => orderApi.confirmation(id), [id]);
  const c = conf.data;

  if (conf.loading) return <p className="text-sm text-ink-muted">Memuat konfirmasi order...</p>;
  if (conf.error || !c)
    return (
      <div className="space-y-4">
        <Link to={`/order/${id}`} className="text-sm font-semibold text-brand underline underline-offset-4">
          ← Kembali ke detail order
        </Link>
        <Alert variant="danger" title="Konfirmasi order tidak dapat dibuka" message={conf.error ?? 'Data tidak ditemukan.'} onRetry={conf.reload} />
      </div>
    );

  const message = buildMessage(c, user?.full_name ?? 'Marketing');
  const waLink = c.whatsapp_number ? `https://wa.me/${c.whatsapp_number}?text=${encodeURIComponent(message)}` : null;
  const sizes = sortSizes(c.styles.flatMap((s) => s.sizes.map((z) => z.size)));
  const intl = c.level_code === 'INTERNASIONAL';

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          title="Konfirmasi Order"
          subtitle={`${c.order_code} · ${c.buyer.buyer_name}`}
          action={
            <>
              <Link
                to={`/order/${c.order_id}`}
                className="rounded-[3px] border border-line-strong bg-surface px-4 py-2 text-[13px] font-semibold text-ink hover:bg-strip"
              >
                ← Detail order
              </Link>
              <Button variant="secondary" onClick={() => printAsFile(`Konfirmasi-Order-${c.order_code}`)}>
                Cetak / Simpan PDF
              </Button>
              {waLink ? (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-[3px] bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-hover"
                >
                  Kirim ke WhatsApp
                </a>
              ) : (
                <Button disabled title="Nomor WhatsApp buyer tidak valid">
                  Kirim ke WhatsApp
                </Button>
              )}
            </>
          }
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_330px] print:block">
        {/* Pratinjau dokumen A4 */}
        <div className="min-w-0 border border-line bg-line-table p-2.5 sm:p-4 print:border-0 print:bg-white print:p-0">
          <article className="mx-auto max-w-[760px] bg-surface p-4 text-[12.5px] text-ink shadow-sm sm:p-8 print:max-w-none print:p-0 print:shadow-none">
            {/* Kepala */}
            <div className="flex flex-col gap-4 border-b-2 border-ink pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6 print:flex-row">
              <div className="flex items-center gap-3">
                <img src={logoSolaris} alt="" className="h-11 w-11" />
                <div>
                  <p className="text-base font-bold">{COMPANY.name}</p>
                  <p className="text-[11px] text-ink-muted">{COMPANY.address}</p>
                  <p className="text-[11px] text-ink-muted">Telp. {COMPANY.phone}</p>
                </div>
              </div>
              <div className="shrink-0 sm:text-right print:text-right">
                <p className="text-base font-bold tracking-wide">KONFIRMASI ORDER</p>
                <p className="font-semibold">{c.order_code}</p>
                <p className="text-[11px] text-ink-muted">Dicetak {formatDate(new Date())}</p>
              </div>
            </div>

            {/* Data buyer dan data order */}
            <div className="mt-4 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
              <section>
                <h2 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">Data buyer</h2>
                <Row label="Nama" value={`${c.buyer.buyer_name} (${c.buyer.buyer_code})`} />
                <Row label="Jenis" value={formatStatus(c.buyer.buyer_type)} />
                <Row label="Alamat" value={`${c.buyer.address}, ${c.buyer.city}`} />
                <Row label="Negara" value={c.buyer.country_name ?? c.buyer.country_code} />
                <Row label="Kontak" value={c.buyer.contact_name} />
                <Row label="Telepon" value={c.buyer.phone} />
                <Row label="Email" value={c.buyer.email ?? '-'} />
                <Row label="NPWP" value={c.buyer.tax_id_no ?? '-'} />
                <Row label="Termin" value={`${c.buyer.payment_term_days} hari`} />
              </section>
              <section>
                <h2 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">Data order</h2>
                <Row label="Tanggal order" value={formatDate(c.order_date)} />
                <Row label="Nomor PO" value={c.buyer_po_no ?? '-'} />
                <Row label="Deadline" value={formatDate(c.deadline)} />
                <Row label="Skema" value={c.scheme} />
                <Row label="Level order" value={c.level_name} />
                <Row label="Mata uang" value={c.currency === 'IDR' ? 'IDR' : `${c.currency} (kurs ${formatNumber(c.exchange_rate)})`} />
                {intl && <Row label="Incoterm" value={c.incoterm ?? '-'} />}
                {intl && <Row label="Tujuan" value={`${c.destination_country ?? '-'} · ${c.destination_port ?? '-'}`} />}
                <Row label="Batas reject" value={formatPercent(c.reject_limit_pct)} />
                <Row label="Sanksi telat" value={c.late_penalty} />
              </section>
            </div>

            {/* Rincian style */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-[11.5px]">
              <thead>
                <tr className="border-b border-ink text-left text-[10.5px] text-ink-muted">
                  <th className="py-1.5 pr-2">No</th>
                  <th className="py-1.5 pr-2">Kode barang</th>
                  <th className="py-1.5 pr-2">Style</th>
                  <th className="py-1.5 pr-2">Warna</th>
                  {sizes.map((z) => (
                    <th key={z} className="py-1.5 pr-2 text-right">
                      {z}
                    </th>
                  ))}
                  <th className="py-1.5 pr-2 text-right">Jumlah</th>
                  <th className="py-1.5 pr-2 text-right">Harga/pcs</th>
                  <th className="py-1.5 pr-2 text-right">Diskon</th>
                  <th className="py-1.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {c.styles.map((s, i) => (
                  <tr key={`${s.item_code}|${s.color}`} className="border-b border-line-table align-top">
                    <td className="py-1.5 pr-2">{i + 1}</td>
                    <td className="py-1.5 pr-2">{s.item_code}</td>
                    <td className="py-1.5 pr-2">{s.item_name}</td>
                    <td className="py-1.5 pr-2"><ColorChip color={s.color} /></td>
                    {sizes.map((z) => {
                      const q = s.sizes.find((x) => x.size === z)?.qty;
                      return (
                        <td key={z} className="py-1.5 pr-2 text-right">
                          {q ? formatNumber(q) : ''}
                        </td>
                      );
                    })}
                    <td className="py-1.5 pr-2 text-right">{formatNumber(s.qty)}</td>
                    <td className="py-1.5 pr-2 text-right">{formatCurrency(s.unit_price, c.currency)}</td>
                    <td className="py-1.5 pr-2 text-right">{formatPercent(s.discount_pct)}</td>
                    <td className="py-1.5 text-right">{formatCurrency(s.subtotal, c.currency)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td colSpan={4 + sizes.length} className="py-2 pr-2 text-right">
                    Total
                  </td>
                  <td className="py-2 pr-2 text-right">{formatNumber(c.total_qty)} pcs</td>
                  <td colSpan={2} />
                  <td className="py-2 text-right">{formatCurrency(c.total_value, c.currency)}</td>
                </tr>
              </tbody>
              </table>
            </div>

            {/* Pengesahan */}
            <div className="mt-8 grid grid-cols-1 gap-6 text-[11.5px] sm:grid-cols-3 print:grid-cols-3">
              <Sign label="Dibuat oleh (Marketing)" name={c.created_by_name} when={formatDateTime(c.created_at)} />
              <Sign label="Disetujui oleh (Pimpinan)" name={c.approved_by_name ?? '-'} when={formatDateTime(c.approved_at)} />
              <Sign label="Buyer" name={c.buyer.contact_name} when="Tanggal: ..................." />
            </div>
            <p className="mt-6 text-[10.5px] text-ink-muted">
              Mohon periksa data di atas. Bila ada yang tidak sesuai, balas pesan WhatsApp ini atau hubungi Marketing {COMPANY.name}.
            </p>
          </article>
        </div>

        {/* Panel kirim ke WhatsApp */}
        <section className="h-fit border border-line bg-surface print:hidden">
          <div className="border-b border-line bg-strip px-4 py-2.5">
            <h2 className="text-[13.5px] font-bold text-ink">Kirim ke WhatsApp buyer</h2>
          </div>
          <div className="space-y-4 p-4 text-[13px]">
            <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5">
              <dt className="text-ink-muted">Tujuan</dt>
              <dd className="font-semibold">
                {c.buyer.contact_name} · {c.buyer.buyer_name}
              </dd>
              <dt className="text-ink-muted">Nomor</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {c.whatsapp_number ? (
                  <>
                    <strong>{prettyNumber(c.whatsapp_number)}</strong>
                    <Badge tone="success">Valid</Badge>
                  </>
                ) : (
                  <span className="text-danger">Nomor WhatsApp buyer tidak valid, perbaiki di Data Buyer.</span>
                )}
              </dd>
            </dl>
            <p className="text-xs text-ink-muted">
              Diambil dari Data Buyer.{' '}
              {user?.role_code === 'MARKETING' && (
                <Link to="/buyer" className="text-brand underline underline-offset-4">
                  Buka Data Buyer
                </Link>
              )}
            </p>

            <div>
              <p className="mb-1.5 font-semibold text-ink">Pesan otomatis</p>
              <p className="border border-line bg-strip p-3 text-[12.5px] leading-relaxed">{message}</p>
              <p className="mt-1 text-xs text-ink-muted">Pesan masih bisa diubah di WhatsApp sebelum dikirim.</p>
            </div>

            <div>
              <p className="mb-1.5 font-semibold text-ink">Langkah</p>
              <ol className="space-y-2">
                {[
                  'Klik Cetak / Simpan PDF, lalu pilih Simpan sebagai PDF.',
                  'Klik Kirim ke WhatsApp. Chat buyer terbuka di tab baru dengan pesan sudah terisi.',
                  'Lampirkan file PDF di chat itu, lalu kirim.',
                ].map((t, i) => (
                  <li key={t} className="grid grid-cols-[22px_1fr] gap-2">
                    <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-gold text-[11px] font-bold text-ink">
                      {i + 1}
                    </span>
                    <span>{t}</span>
                  </li>
                ))}
              </ol>
            </div>

            <p className="bg-note-bg p-3 text-[12.5px] text-note-ink">
              WhatsApp tidak bisa melampirkan file lewat tautan, jadi PDF dilampirkan manual.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[92px_1fr] gap-2 leading-relaxed">
      <span className="text-ink-muted">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function Sign({ label, name, when }: { label: string; name: string; when: string }) {
  return (
    <div>
      <p className="text-ink-muted">{label}</p>
      <div className="h-12" />
      <p className="border-t border-ink pt-1 font-bold">{name}</p>
      <p className="text-ink-muted">{when}</p>
    </div>
  );
}
