import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import logoSolaris from '../../assets/logo-solaris.png';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchNotifications,
  markNotificationRead,
  type NotificationRecord,
} from '../../lib/api/admin';
import { formatDateTime, formatRole } from '../../lib/format';
import type { MenuItem } from '../../types/api';

const POLL_INTERVAL_MS = 30_000;

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatGroupTitle(group: string): string {
  return group
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function MenuIcon({ path }: { path: string }) {
  const props = {
    width: 17,
    height: 17,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'shrink-0',
    'aria-hidden': true,
  };

  if (path === '/beranda') {
    return (
      <svg {...props}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
        <path d="M9.5 20v-6h5v6" />
      </svg>
    );
  }
  if (path === '/dashboard') {
    return (
      <svg {...props}>
        <path d="M4 20h16" />
        <path d="M7 20v-7" />
        <path d="M12 20V7" />
        <path d="M17 20v-4" />
      </svg>
    );
  }
  if (path === '/persetujuan') {
    return (
      <svg {...props}>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="m8.5 12 2.5 2.5 4.5-5" />
      </svg>
    );
  }
  if (path === '/order/baru') {
    return (
      <svg {...props}>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    );
  }
  if (path === '/order' || path === '/log-aktivitas') {
    return (
      <svg {...props}>
        <path d="M9 6h11M9 12h11M9 18h11" />
        <circle cx="5" cy="6" r="1" fill="currentColor" />
        <circle cx="5" cy="12" r="1" fill="currentColor" />
        <circle cx="5" cy="18" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (path === '/riwayat-harga') {
    return (
      <svg {...props}>
        <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
        <circle cx="7" cy="7" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  if (path === '/buyer' || path === '/pengguna') {
    return (
      <svg {...props}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="3.5" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a3.5 3.5 0 0 1 0 6.75" />
      </svg>
    );
  }
  if (path === '/bahan-baku') {
    return (
      <svg {...props}>
        <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
        <path d="m3 12 9 4.5 9-4.5" />
        <path d="m3 16.5 9 4.5 9-4.5" />
      </svg>
    );
  }
  if (path === '/spk' || path === '/rekap') {
    return (
      <svg {...props}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M8 13h8M8 17h5" />
      </svg>
    );
  }
  if (path === '/progres') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  if (path === '/qc') {
    return (
      <svg {...props}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (path === '/pengiriman' || path === '/riwayat-pengiriman') {
    return (
      <svg {...props}>
        <path d="M1 3h13v11H1z" />
        <path d="M14 8h4l3 3v3h-7V8z" />
        <circle cx="5.5" cy="17.5" r="2" />
        <circle cx="17.5" cy="17.5" r="2" />
      </svg>
    );
  }
  if (path === '/supplier') {
    return (
      <svg {...props}>
        <path d="m12 2 8 4.5v11L12 22l-8-4.5v-11L12 2z" />
        <path d="M12 22V12M20 6.5 12 12 4 6.5" />
      </svg>
    );
  }
  if (path === '/sesi') {
    return (
      <svg {...props}>
        <rect x="3" y="4" width="18" height="12" rx="1.5" />
        <path d="M8 20h8M12 16v4" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M4 10h16M10 10v10" />
    </svg>
  );
}

export function AppLayout() {
  const { user, logout, refreshMe } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const profileRef = useRef<HTMLDivElement | null>(null);

  // Notifikasi real-time (polling 30 detik)
  const [unreadCount, setUnreadCount] = useState<number>(
    user?.unread_notifications ?? 0,
  );
  const [popupNotif, setPopupNotif] = useState<NotificationRecord | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const lastSinceRef = useRef<string | undefined>(undefined);
  const initializedRef = useRef(false);

  useEffect(() => {
    setUnreadCount(user?.unread_notifications ?? 0);
  }, [user?.unread_notifications]);

  // Tutup dropdown profil bila klik di luar atau tekan Esc
  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') setProfileOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (!user || user.must_change_password) return;
    let cancelled = false;

    async function pollNotifications() {
      try {
        const res = await fetchNotifications({
          unread: true,
          since: initializedRef.current ? lastSinceRef.current : undefined,
          per_page: 5,
          background: true,
        });
        if (cancelled) return;
        setUnreadCount(res.meta.unread_count);

        if (!initializedRef.current) {
          res.items.forEach((n) => seenIdsRef.current.add(n.id));
          lastSinceRef.current = res.items[0]?.created_at ?? new Date().toISOString();
          initializedRef.current = true;
          return;
        }

        const newest = res.items.find((n) => !seenIdsRef.current.has(n.id));
        res.items.forEach((n) => seenIdsRef.current.add(n.id));
        if (res.items[0]?.created_at) {
          lastSinceRef.current = res.items[0].created_at;
        }
        if (newest) setPopupNotif(newest);
      } catch {
        // Abaikan error sementara saat polling latar belakang
      }
    }

    void pollNotifications();
    const timer = window.setInterval(() => void pollNotifications(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user?.id, user?.must_change_password]);

  // Kelompokkan menu berdasarkan field `group`
  const menuGroups = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of user?.menus ?? []) {
      const groupName = item.group ?? 'MENU UTAMA';
      const list = map.get(groupName) ?? [];
      list.push(item);
      map.set(groupName, list);
    }
    return Array.from(map.entries());
  }, [user?.menus]);

  // Breadcrumb otomatis dari route saat ini
  const breadcrumb = useMemo(() => {
    const path = location.pathname;
    if (path === '/ganti-password') return { parent: 'Profil', current: 'Ganti Password' };
    if (path === '/riwayat-login') return { parent: 'Profil', current: 'Riwayat Login Saya' };
    if (path === '/notifikasi') return { parent: null, current: 'Notifikasi' };

    const menus = user?.menus ?? [];
    const exact = menus.find((m) => m.path === path);
    if (exact) {
      return {
        parent: formatGroupTitle(exact.group ?? 'MENU UTAMA'),
        current: exact.label,
      };
    }

    // Sub-halaman (mis. /order/:id, /order/:id/konfirmasi, /dashboard/:id, /persetujuan/:id)
    const parentMenu = menus
      .filter((m) => m.path !== '/beranda' && path.startsWith(`${m.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0];

    if (parentMenu) {
      const lastSegment = decodeURIComponent(path.split('/').filter(Boolean).pop() ?? '');
      const label =
        lastSegment === 'konfirmasi'
          ? 'Konfirmasi Order'
          : lastSegment === 'baru'
            ? 'Tambah'
            : lastSegment;
      return { parent: parentMenu.label, current: label };
    }

    return { parent: 'Menu Utama', current: 'Beranda' };
  }, [location.pathname, user?.menus]);

  async function handleLogout() {
    setProfileOpen(false);
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  async function handlePopupOpen(notif: NotificationRecord) {
    setPopupNotif(null);
    try {
      await markNotificationRead(notif.id);
      setUnreadCount((prev) => Math.max(0, prev - 1));
      await refreshMe();
    } catch {
      // Tetap arahkan pengguna
    }
    navigate(notif.link || '/notifikasi');
  }

  async function handlePopupMarkRead(notif: NotificationRecord) {
    setPopupNotif(null);
    try {
      await markNotificationRead(notif.id);
      setUnreadCount((prev) => Math.max(0, prev - 1));
      await refreshMe();
    } catch {
      // Abaikan
    }
  }

  function handleToggleSidebar() {
    if (window.innerWidth < 1024) {
      setMobileSidebarOpen((prev) => !prev);
    } else {
      setSidebarCollapsed((prev) => !prev);
    }
  }

  function toggleGroup(groupName: string) {
    setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
  }

  if (user?.must_change_password && location.pathname !== '/ganti-password') {
    return <Navigate to="/ganti-password" replace />;
  }

  const systemSubtitle =
    user?.role_code === 'SUPERADMIN'
      ? 'Pengelolaan Basis Data'
      : 'Sistem Informasi Order & Produksi';

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Header Atas Arang (#232624), tinggi 56px */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-charcoal px-4 text-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleSidebar}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[3px] border border-white/15 bg-transparent text-sidebar-ink transition-colors hover:bg-sidebar-hover hover:text-white"
            aria-label="Lipat atau buka menu"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>

          <Link
            to={user?.role_code === 'SUPERADMIN' ? '/smbd/data' : '/beranda'}
            className="flex items-center gap-2.5"
          >
            <img
              src={logoSolaris}
              alt="Logo Solaris"
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="text-[14px] font-bold tracking-[0.08em] text-white">
              SOLARIS
            </span>
          </Link>

          <span className="hidden h-5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />
          <span className="hidden text-[12.5px] font-normal text-sidebar-muted sm:inline">
            {systemSubtitle}
          </span>
        </div>

        {/* Kanan: Lonceng Notifikasi + Menu Profil */}
        <div className="flex items-center gap-3">
          <Link
            to="/notifikasi"
            aria-label={
              unreadCount > 0 ? `Notifikasi (${unreadCount} belum dibaca)` : 'Notifikasi'
            }
            className="relative flex h-8 w-8 items-center justify-center rounded-[3px] border border-white/15 text-sidebar-ink transition-colors hover:bg-sidebar-hover hover:text-white"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-charcoal">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </Link>

          <span className="h-5 w-px bg-white/15" aria-hidden="true" />

          {/* Menu Profil */}
          {user && (
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex cursor-pointer items-center gap-2.5 rounded-[3px] px-1.5 py-1 text-left transition-colors hover:bg-sidebar-hover"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold text-[11px] font-bold text-charcoal">
                  {getInitials(user.full_name)}
                </span>
                <div className="hidden leading-tight sm:block">
                  <p className="text-[12.5px] font-semibold text-white">
                    {user.full_name}
                  </p>
                  <p className="text-[11px] text-sidebar-muted">
                    {formatRole(user.role_code)}
                  </p>
                </div>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className={`text-sidebar-muted transition-transform ${profileOpen ? 'rotate-180' : ''}`}
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-52 border border-line bg-surface py-1 text-ink shadow-md"
                >
                  <div className="border-b border-line px-3.5 py-2 sm:hidden">
                    <p className="truncate text-xs font-semibold text-ink">
                      {user.full_name}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {formatRole(user.role_code)}
                    </p>
                  </div>
                  <Link
                    to="/ganti-password"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 text-[13px] text-ink hover:bg-strip"
                  >
                    Ganti Password
                  </Link>
                  <Link
                    to="/riwayat-login"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="block px-3.5 py-2 text-[13px] text-ink hover:bg-strip"
                  >
                    Riwayat Login Saya
                  </Link>
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="block w-full cursor-pointer px-3.5 py-2 text-left text-[13px] font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
                  >
                    {loggingOut ? 'Keluar...' : 'Keluar'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Pop-up Notifikasi Baru */}
      {popupNotif && (
        <div
          role="status"
          className="no-print fixed top-16 right-5 z-50 w-80 max-w-[calc(100vw-2.5rem)] border border-line border-l-4 border-l-gold bg-surface p-4 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-bold text-ink">Notifikasi baru</p>
            <button
              type="button"
              onClick={() => setPopupNotif(null)}
              className="cursor-pointer text-xs text-ink-muted hover:text-ink"
              aria-label="Tutup pop-up notifikasi"
            >
              ✕
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink">
            {popupNotif.message}
          </p>
          <div className="mt-3 flex items-center gap-3 text-[11px]">
            <span className="text-ink-muted">
              {formatDateTime(popupNotif.created_at)}
            </span>
            <button
              type="button"
              onClick={() => void handlePopupOpen(popupNotif)}
              className="cursor-pointer font-semibold text-brand underline underline-offset-2 hover:text-brand-hover"
            >
              Buka
            </button>
            <button
              type="button"
              onClick={() => void handlePopupMarkRead(popupNotif)}
              className="cursor-pointer font-medium text-ink-muted underline underline-offset-2 hover:text-ink"
            >
              Tandai dibaca
            </button>
          </div>
        </div>
      )}

      {/* Body: Sidebar Arang + Area Konten */}
      <div className="flex min-h-0 flex-1">
        {mobileSidebarOpen && (
          <div
            className="no-print fixed inset-0 z-30 bg-black/45 lg:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}

        <aside
          className={[
            'no-print fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col bg-sidebar text-sidebar-ink transition-all duration-200 lg:sticky lg:top-14 lg:z-20 lg:h-[calc(100vh-3.5rem)] lg:translate-x-0',
            sidebarCollapsed ? 'w-[248px] lg:w-[68px]' : 'w-[248px]',
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full',
          ].join(' ')}
        >
          <div className="flex h-14 items-center justify-between border-b border-white/10 px-4 lg:hidden">
            <span className="text-[13px] font-bold tracking-[0.08em] text-white">MENU</span>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[3px] border border-white/15 text-sidebar-ink hover:bg-sidebar-hover hover:text-white"
              aria-label="Tutup menu"
            >
              ✕
            </button>
          </div>
          <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
            {menuGroups.map(([groupName, items]) => {
              const isGroupCollapsed = Boolean(collapsedGroups[groupName]);
              return (
                <div key={groupName}>
                  {!sidebarCollapsed && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupName)}
                      className="mb-1.5 flex w-full cursor-pointer items-center justify-between px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-sidebar-muted hover:text-sidebar-ink"
                    >
                      <span>{groupName}</span>
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className={`transition-transform ${isGroupCollapsed ? '-rotate-90' : ''}`}
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                  )}

                  {!isGroupCollapsed && (
                    <div className="space-y-0.5">
                      {items.map((item) => (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          end={item.path === '/order' || item.path === '/beranda'}
                          title={sidebarCollapsed ? item.label : undefined}
                          onClick={() => setMobileSidebarOpen(false)}
                          className={({ isActive }) =>
                            [
                              'flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-[13px] transition-colors',
                              sidebarCollapsed ? 'justify-center px-0' : '',
                              isActive
                                ? 'bg-sidebar-active font-semibold text-charcoal'
                                : 'font-normal text-sidebar-ink hover:bg-sidebar-hover hover:text-white',
                            ].join(' ')
                          }
                        >
                          <MenuIcon path={item.path} />
                          {!sidebarCollapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Konten Utama + Footer */}
        <div className="flex min-w-0 flex-1 flex-col bg-canvas">
          <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
            <div className="mx-auto max-w-6xl">
              {/* Breadcrumb */}
              <nav
                aria-label="Breadcrumb"
                className="no-print mb-2 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted"
              >
                {breadcrumb.parent && (
                  <>
                    <span>{breadcrumb.parent}</span>
                    <span className="text-line-strong">/</span>
                  </>
                )}
                <span className="font-semibold text-ink">{breadcrumb.current}</span>
              </nav>

              <Outlet />
            </div>
          </main>

          {/* Footer */}
          <footer className="no-print flex min-h-10 shrink-0 items-center justify-between border-t border-line bg-surface px-4 py-2 text-[11.5px] text-ink-muted sm:px-6 lg:px-8">
            <span>© 2026 PT Solaris Eternal Apparels. Hak cipta dilindungi.</span>
            <span className="hidden sm:inline">
              Sistem Informasi Order &amp; Produksi · Versi 2.1
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}