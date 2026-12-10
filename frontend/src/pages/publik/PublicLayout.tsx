import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import logoSolaris from '../../assets/logo-solaris.png';
import { LoginModal } from '../../components/auth/LoginModal';
import { useAuth } from '../../contexts/AuthContext';
import { COMPANY } from '../../lib/company';

// Kerangka halaman publik sebelum login (KONTRAK K-18, 15.8): header putih, isi, footer arang.
// Tombol Masuk membuka jendela login milik A (LoginModal). Pengguna yang sudah login
// melihat tombol "Buka sistem" yang menuju /beranda (atau /smbd/data untuk SUPERADMIN).

export const WRAP = 'mx-auto w-full max-w-[1120px] px-4 sm:px-6 lg:px-10';

export function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <span className={`text-[12px] font-bold uppercase tracking-[0.16em] sm:text-[13px] ${dark ? 'text-gold' : 'text-brand'}`}>
      {children}
    </span>
  );
}

function Brand({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-1.5 sm:gap-3 no-underline">
      <img src={logoSolaris} alt="" className="h-7 w-7 sm:h-[42px] sm:w-[42px]" />
      <span className="flex flex-col leading-tight">
        <strong className={`text-[14px] tracking-[0.06em] sm:text-[18px] sm:tracking-[0.08em] ${dark ? 'text-white' : 'text-ink'}`}>
          SOLARIS
        </strong>
        <span
          className={`${compact ? 'hidden sm:block' : 'block'} text-[10px] tracking-[0.16em] sm:text-[11px] sm:tracking-[0.2em] ${
            dark ? 'text-sidebar-muted' : 'text-ink-muted'
          }`}
        >
          ETERNAL APPARELS
        </span>
      </span>
    </Link>
  );
}

export function PublicLayout({
  active,
  initialLoginOpen = false,
  loginRedirectTo,
  children,
}: {
  active: 'home' | 'about';
  initialLoginOpen?: boolean;
  /** Halaman tujuan setelah login berhasil (dari /login saat sesi habis); kosong = beranda sesuai role */
  loginRedirectTo?: string;
  children: (openLogin: () => void) => ReactNode;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loginOpen, setLoginOpen] = useState(initialLoginOpen);

  const openLogin = () => {
    if (user) navigate(user.role_code === 'SUPERADMIN' ? '/smbd/data' : '/beranda');
    else setLoginOpen(true);
  };

  const navLink = (label: string, to: string, on: boolean) => (
    <Link
      to={to}
      aria-current={on ? 'page' : undefined}
      className={`whitespace-nowrap py-1.5 text-[13px] sm:py-2 sm:text-[15px] no-underline ${
        on ? 'font-bold text-ink shadow-[inset_0_-3px_0_var(--color-gold)]' : 'font-semibold text-ink-muted hover:text-ink'
      }`}
    >
      {label}
    </Link>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-white text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur-sm">
        <div className={`${WRAP} flex h-[60px] items-center justify-between gap-2 sm:h-[78px]`}>
          <Brand compact />
          <nav aria-label="Menu utama" className="flex shrink-0 items-center gap-2.5 sm:gap-8">
            {navLink('Beranda', '/', active === 'home')}
            {navLink('Tentang', '/tentang', active === 'about')}
            <button
              type="button"
              onClick={openLogin}
              className="cursor-pointer whitespace-nowrap rounded-[3px] bg-brand px-3 py-1.5 text-[13px] font-bold text-white hover:bg-brand-hover sm:px-6 sm:py-2.5 sm:text-[15px]"
            >
              {user ? 'Buka sistem' : 'Masuk'}
            </button>
          </nav>
        </div>
      </header>

      <main>{children(openLogin)}</main>

      <footer className="bg-charcoal text-white">
        <div className={`${WRAP} grid gap-10 pt-13 pb-10 md:grid-cols-[1.2fr_1fr_1fr]`}>
          <div className="space-y-3.5">
            <Brand dark />
            <p className="text-[15px] leading-relaxed text-sidebar-ink">Produsen garmen di Surakarta sejak 2011.</p>
          </div>
          <div className="space-y-2.5">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.14em] text-gold">Alamat</h2>
            <p className="text-[15px] leading-relaxed text-sidebar-ink">
              Jl. Mr. Sartono No.66, Mojosongo,
              <br />
              Kec. Jebres, Kota Surakarta,
              <br />
              Jawa Tengah 57128
            </p>
          </div>
          <div className="space-y-2.5">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.14em] text-gold">Kontak</h2>
            {/* T-21: hanya telepon kantor dan email; nomor HP pribadi tidak ditampilkan */}
            <ul className="space-y-1 text-[15px] text-sidebar-ink">
              <li>{COMPANY.phone}</li>
              <li>
                <a href={`mailto:${COMPANY.email}`} className="text-white underline underline-offset-4">
                  {COMPANY.email}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className={WRAP}>
          <p className="border-t border-white/10 py-5 text-[13.5px] text-sidebar-muted">© 2026 {COMPANY.name}</p>
        </div>
      </footer>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} redirectTo={loginRedirectTo} />
    </div>
  );
}
