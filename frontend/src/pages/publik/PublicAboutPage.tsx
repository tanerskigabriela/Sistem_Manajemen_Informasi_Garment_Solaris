import type { ReactNode } from 'react';
import { Eyebrow, PublicLayout, WRAP } from './PublicLayout';

// Tentang (`/tentang`), KONTRAK K-18 dan 15.8. Isi dari profil perusahaan; struktur organisasi dari BRD.

const QUALITY = [
  'Perencanaan produksi yang terstruktur untuk pengiriman tepat waktu',
  'Kepatuhan pada spesifikasi teknis dan standar mutu yang disepakati',
  'Koordinasi pengiriman sesuai jadwal',
  'Perbaikan berkelanjutan dan disiplin operasional',
];

const MISSION = [
  'Menghasilkan pakaian berkualitas melalui kontrol mutu yang ketat dan perbaikan proses berkelanjutan',
  'Memenuhi bahkan melampaui harapan pelanggan melalui produksi yang andal dan tepat waktu',
  'Membangun kemitraan jangka panjang berdasarkan kepercayaan, konsistensi, dan profesionalisme',
  'Tumbuh secara berkelanjutan sebagai produsen garmen global yang tepercaya',
];

const GROUPS = [
  { name: 'Operation Support', cols: 2, units: ['Marketing', 'Fin & Acc', 'HRD', 'Purchasing'] },
  { name: 'Production', cols: 2, units: ['Cutting', 'Sewing', 'Trimming', 'Finishing', 'Ironing', 'Packing'] },
  { name: 'Production Support', cols: 1, units: ['Quality Control', 'Maintenance'] },
];

function Checks({ items, size = 'text-base' }: { items: string[]; size?: string }) {
  return (
    <ul className="space-y-3.5">
      {items.map((t) => (
        <li key={t} className={`flex items-start gap-3 leading-relaxed text-ink-muted ${size}`}>
          <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] bg-brand-soft">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-brand)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function Box({ children, kind }: { children: ReactNode; kind: 'top' | 'group' | 'unit' }) {
  const style = {
    top: 'min-w-[160px] border-[1.5px] border-gold bg-gold',
    group: 'min-w-[160px] border-[1.5px] border-ink bg-white',
    unit: 'min-w-[112px] border border-line bg-white',
  }[kind];
  return <span className={`inline-block rounded-[3px] px-3 py-2.5 text-center text-sm font-semibold text-ink ${style}`}>{children}</span>;
}

const VLine = ({ h = 'h-[22px]' }: { h?: string }) => <span aria-hidden="true" className={`w-0.5 bg-ink ${h}`} />;

export default function PublicAboutPage() {
  return (
    <PublicLayout active="about">
      {() => (
        <>
          {/* Pembuka (arang) */}
          <section className="bg-charcoal pt-12 pb-12 sm:pt-18 sm:pb-16">
            <div className={`${WRAP} space-y-3.5`}>
              <Eyebrow dark>Tentang kami</Eyebrow>
              <h1 className="text-[30px] leading-[1.1] font-bold text-white sm:text-[42px] lg:text-[52px] lg:leading-[1.06]">
                PT Solaris Eternal Apparels
              </h1>
              <p className="max-w-[760px] text-[15px] leading-relaxed text-sidebar-ink sm:text-[16.5px]">
                Berdiri di Solo pada tahun 2011. Dengan pengalaman lebih dari satu dekade, kami memproduksi pakaian berkualitas
                yang memenuhi standar internasional, didukung tenaga kerja terampil dan tim manajemen yang berpengalaman.
              </p>
            </div>
          </section>

          {/* Kontrol mutu */}
          <section className="py-14 sm:py-22">
            <div className={`${WRAP} grid items-start gap-8 md:grid-cols-2 md:gap-14`}>
              <div className="space-y-3">
                <Eyebrow>Mutu di setiap tahap</Eyebrow>
                <h2 className="text-[26px] leading-tight font-bold text-ink sm:text-[36px]">Kontrol mutu bertingkat</h2>
                <p className="text-[15px] leading-relaxed text-ink-muted sm:text-[16.5px]">
                  Mutu dijaga sejak bahan datang sampai barang dikemas. Petugas QC yang berpengalaman memantau setiap fase
                  produksi agar hasilnya konsisten, presisi, dan sesuai standar buyer.
                </p>
              </div>
              <Checks items={QUALITY} />
            </div>
          </section>

          {/* Visi dan misi (arang, kartu putih) */}
          <section className="bg-charcoal py-14 sm:py-22">
            <div className={`${WRAP} space-y-3`}>
              <Eyebrow dark>Arah perusahaan</Eyebrow>
              <h2 className="text-[26px] leading-tight font-bold text-white sm:text-[36px]">Visi dan misi</h2>
              <div className="mt-5 grid gap-5 md:grid-cols-[1fr_1.2fr]">
                <div className="space-y-3 rounded-[4px] border-t-[3px] border-t-gold bg-white p-5 sm:p-7">
                  <h3 className="text-xl font-bold text-ink">Visi</h3>
                  <p className="text-[14.5px] leading-relaxed text-ink-muted sm:text-[15.5px]">
                    Menjadi perusahaan garmen bereputasi global yang konsisten menghasilkan produk berstandar internasional,
                    menjaga kontrol mutu yang ketat, dan mengirim tepat waktu demi kepuasan pelanggan.
                  </p>
                </div>
                <div className="space-y-3 rounded-[4px] border-t-[3px] border-t-gold bg-white p-5 sm:p-7">
                  <h3 className="text-xl font-bold text-ink">Misi</h3>
                  <Checks items={MISSION} size="text-[14.5px] sm:text-[15.5px]" />
                </div>
              </div>
            </div>
          </section>

          {/* Struktur organisasi */}
          <section className="py-14 sm:py-22">
            <div className={`${WRAP} space-y-3`}>
              <Eyebrow>Organisasi</Eyebrow>
              <h2 className="text-[26px] leading-tight font-bold text-ink sm:text-[36px]">Struktur organisasi</h2>
              <p className="text-xs text-ink-muted md:hidden">Geser ke samping untuk melihat seluruh bagan.</p>
              <div
                role="img"
                aria-label="President, lalu Manager, lalu Operation Support (Marketing, Fin and Acc, HRD, Purchasing), Production (Cutting, Sewing, Trimming, Finishing, Ironing, Packing), dan Production Support (Quality Control, Maintenance)."
                className="mt-4 overflow-x-auto rounded-[4px] border border-line bg-white px-4 py-8 sm:mt-5 sm:px-6 sm:py-10"
              >
                <div className="flex min-w-[760px] flex-col items-center">
                  <Box kind="top">President</Box>
                  <VLine />
                  <Box kind="top">Manager</Box>
                  <VLine />
                  <div className="flex gap-11 border-t-2 border-ink px-5">
                    {GROUPS.map((g) => (
                      <div key={g.name} className="flex flex-col items-center">
                        <VLine h="h-5" />
                        <Box kind="group">{g.name}</Box>
                        <VLine h="h-3.5" />
                        <div
                          className="grid gap-2 rounded-[4px] border border-dashed border-line-strong p-3"
                          style={{ gridTemplateColumns: `repeat(${g.cols}, auto)` }}
                        >
                          {g.units.map((u) => (
                            <Box key={u} kind="unit">
                              {u}
                            </Box>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </PublicLayout>
  );
}
