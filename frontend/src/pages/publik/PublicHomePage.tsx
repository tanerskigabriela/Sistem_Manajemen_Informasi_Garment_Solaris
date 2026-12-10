import { Link } from 'react-router-dom';
import logoSolaris from '../../assets/logo-solaris.png';
import { Eyebrow, PublicLayout, WRAP } from './PublicLayout';

// Beranda publik (`/`), KONTRAK K-18 dan 15.8. Isi dari profil perusahaan;
// alur produksi disamakan dengan 6 tahap BRD (T-22).

const STATS = [
  { value: '2011', label: 'Berdiri di Surakarta' },
  { value: '± 175', label: 'Karyawan' },
  { value: '4 lini', label: 'Produksi jahit' },
  { value: '30–60 hari', label: 'Lead time produksi' },
];

const STAGES = [
  { name: 'Cutting', text: 'Kain dipotong sesuai pola dan ukuran setiap style.' },
  { name: 'Sewing', text: 'Potongan kain dijahit menjadi pakaian di lini jahit.' },
  { name: 'Trimming', text: 'Sisa benang dan bagian yang berlebih dirapikan.' },
  { name: 'Finishing', text: 'Detail akhir dikerjakan agar tampilan sesuai spesifikasi.' },
  { name: 'Ironing', text: 'Pakaian disetrika agar rapi dan ukurannya sesuai.' },
  { name: 'Packing', text: 'Barang yang lolos QC dikemas sesuai instruksi buyer.' },
];

const FACILITIES = [
  { value: '4 × 25', label: 'Lini jahit, masing-masing 25 mesin jahit industri' },
  { value: '2 meja', label: 'Meja potong berukuran 1,5 × 12 meter' },
  { value: '14 setrika uap', label: '2 per lini jahit dan 6 untuk finishing' },
  { value: '6 tahap', label: 'Tahap produksi, masing-masing diperiksa QC kecuali Packing' },
];

export default function PublicHomePage({
  initialLoginOpen = false,
  loginRedirectTo,
}: {
  initialLoginOpen?: boolean;
  loginRedirectTo?: string;
}) {
  return (
    <PublicLayout active="home" initialLoginOpen={initialLoginOpen} loginRedirectTo={loginRedirectTo}>
      {(openLogin) => (
        <>
          {/* Pembuka */}
          <section className="bg-white pt-10 pb-18 sm:pt-16 sm:pb-24">
            <div className={`${WRAP} grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10`}>
              <div className="space-y-4">
                <Eyebrow>{'PT Solaris Eternal Apparels'}</Eyebrow>
                <h1 className="text-[30px] leading-[1.1] font-bold text-ink sm:text-[42px] lg:text-[52px] lg:leading-[1.06]">
                  Produsen garmen yang andal untuk buyer lokal dan global
                </h1>
                <p className="text-[15px] leading-relaxed text-ink-muted sm:text-[16.5px]">
                  Mitra produksi garmen dengan mutu yang konsisten, produksi yang terkendali, dan waktu pengerjaan yang
                  dapat diandalkan, didukung proses manufaktur yang terstruktur.
                </p>
                <div className="flex flex-wrap gap-3 pt-2 sm:gap-3.5 sm:pt-2.5">
                  <button
                    type="button"
                    onClick={openLogin}
                    className="cursor-pointer rounded-[3px] bg-brand px-5 py-2.5 text-[14px] font-bold text-white hover:bg-brand-hover sm:px-6.5 sm:py-3 sm:text-[15px]"
                  >
                    Masuk ke sistem
                  </button>
                  <Link
                    to="/tentang"
                    className="rounded-[3px] border-[1.5px] border-ink px-5 py-[9px] text-[14px] font-bold text-ink no-underline hover:bg-strip sm:px-6 sm:py-[11px] sm:text-[15px]"
                  >
                    Tentang kami
                  </Link>
                </div>
              </div>
              <div className="relative mx-auto flex h-[220px] w-[220px] items-center justify-center sm:h-[320px] sm:w-[320px] lg:h-[420px] lg:w-[420px]">
                <span
                  aria-hidden="true"
                  className="absolute inset-[24px] rounded-full bg-note-bg sm:inset-[36px] lg:inset-[46px]"
                />
                <img
                  src={logoSolaris}
                  alt=""
                  className="relative h-full w-full animate-[spin_30s_linear_infinite]"
                />
              </div>
            </div>
          </section>

          {/* Angka singkat */}
          <div className={`${WRAP} relative -mt-10 sm:-mt-12`}>
            <div className="grid grid-cols-2 rounded-[4px] border border-line border-t-[3px] border-t-gold bg-white lg:grid-cols-4">
              {STATS.map((s, i) => (
                <div
                  key={s.label}
                  className={`px-4 py-4 sm:px-7 sm:py-6 ${
                    i >= 2 ? 'border-t border-line lg:border-t-0' : ''
                  } ${i % 2 === 1 ? 'border-l border-line' : ''} ${i > 0 ? 'lg:border-l lg:border-line' : ''}`}
                >
                  <strong className="block text-[22px] text-ink sm:text-[30px]">{s.value}</strong>
                  <span className="text-xs text-ink-muted sm:text-sm">{s.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Alur produksi (6 tahap BRD) */}
          <section className="py-14 sm:py-22">
            <div className={`${WRAP} space-y-3`}>
              <Eyebrow>Alur produksi</Eyebrow>
              <h2 className="text-[26px] leading-tight font-bold text-ink sm:text-[36px]">
                Enam tahap yang terstruktur dan terkendali
              </h2>
              <p className="max-w-[640px] text-[15px] leading-relaxed text-ink-muted sm:text-[16.5px]">
                Quality Control memeriksa hasil setiap tahap kecuali Packing. Hanya barang yang lolos yang dilanjutkan ke
                tahap berikutnya atau dikirim.
              </p>
              <ol className="mt-6 grid gap-4 sm:mt-7 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
                {STAGES.map((s, i) => (
                  <li key={s.name} className="flex flex-col gap-2 rounded-[4px] border border-line bg-white p-5 sm:gap-2.5 sm:p-6">
                    <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-gold text-[15px] font-bold text-ink">
                      {i + 1}
                    </span>
                    <h3 className="text-lg font-bold text-ink">{s.name}</h3>
                    <p className="text-[14.5px] leading-relaxed text-ink-muted sm:text-[15px]">{s.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Fasilitas (arang) */}
          <section className="bg-charcoal py-14 sm:py-22">
            <div className={`${WRAP} space-y-3`}>
              <Eyebrow dark>Fasilitas produksi</Eyebrow>
              <h2 className="text-[26px] leading-tight font-bold text-white sm:text-[36px]">
                Kapasitas untuk order kecil hingga besar
              </h2>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
                {FACILITIES.map((f) => (
                  <div key={f.value} className="rounded-[4px] border border-[#3f4441] border-t-[3px] border-t-gold bg-[#2e3230] p-5 sm:p-6">
                    <strong className="block text-[22px] text-white sm:text-[26px]">{f.value}</strong>
                    <span className="text-[14px] leading-relaxed text-sidebar-ink sm:text-[14.5px]">{f.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      )}
    </PublicLayout>
  );
}
