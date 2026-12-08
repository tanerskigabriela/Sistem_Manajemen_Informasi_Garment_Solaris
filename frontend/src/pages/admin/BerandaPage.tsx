import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  PageHeader,
  StatusBadge,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchActivityLogs,
  fetchPasswordResetRequests,
  fetchUsers,
  unlockUser,
  type ActivityLogRecord,
  type PasswordResetRequestRecord,
  type UserRecord,
} from '../../lib/api/admin';
import { formatDateTime, formatRole } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { BerandaMarketing, BerandaPimpinan } from '../order/BerandaOrder';
import { BerandaPPIC, BerandaQC, BerandaSupervisor } from '../produksi/BerandaProduksi';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function formatTodayIndo(): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function AdminBeranda() {
  const navigate = useNavigate();
  const [resetRequests, setResetRequests] = useState<
    PasswordResetRequestRecord[]
  >([]);
  const [lockedUsers, setLockedUsers] = useState<UserRecord[]>([]);
  const [failedLogins, setFailedLogins] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resetRes, lockedRes, logsRes] = await Promise.all([
        fetchPasswordResetRequests({ status: 'MENUNGGU', per_page: 5 }),
        fetchUsers({ is_locked: true, per_page: 5 }),
        fetchActivityLogs({ action_type: 'LOGIN_GAGAL', per_page: 5 }),
      ]);
      setResetRequests(resetRes.items);
      setLockedUsers(lockedRes.items);
      setFailedLogins(logsRes.items);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleUnlock(userId: string) {
    setUnlockingId(userId);
    try {
      await unlockUser(userId);
      await loadData();
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setUnlockingId(null);
    }
  }

  if (loading) {
    return (
      <div className="border border-line bg-surface p-8 text-center text-sm text-ink-muted">
        Memuat ringkasan beranda...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <Alert
          variant="danger"
          message={error}
          onRetry={() => void loadData()}
        />
      )}

      {/* Kartu 1: Permintaan reset password */}
      <Card
        title="Permintaan reset password"
        count={resetRequests.length}
        linkLabel="Manajemen Pengguna →"
        linkTo="/pengguna?tab=reset"
      >
        {resetRequests.length === 0 ? (
          <p className="px-4 py-5 text-[13px] text-ink-muted">
            Tidak ada permintaan reset password yang menunggu.
          </p>
        ) : (
          <ul className="divide-y divide-line-table">
            {resetRequests.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <StatusBadge tone="warning">Menunggu</StatusBadge>
                  <div>
                    <p className="text-[13px] font-semibold text-ink">
                      {req.username} · {req.full_name}
                    </p>
                    <p className="text-[12px] text-ink-muted">
                      {formatRole(req.role_code)} · diajukan{' '}
                      {formatDateTime(req.requested_at)}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => navigate('/pengguna?tab=reset')}
                >
                  Proses
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Kartu 2 & 3 sejajar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Akun terkunci */}
        <Card
          title="Akun terkunci"
          count={lockedUsers.length}
          linkLabel="Manajemen Pengguna →"
          linkTo="/pengguna"
        >
          {lockedUsers.length === 0 ? (
            <p className="px-4 py-5 text-[13px] text-ink-muted">
              Tidak ada akun yang terkunci.
            </p>
          ) : (
            <ul className="divide-y divide-line-table">
              {lockedUsers.map((u) => (
                <li
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <StatusBadge tone="danger">Terkunci</StatusBadge>
                    <div>
                      <p className="text-[13px] font-semibold text-ink">
                        {u.username} · {u.full_name}
                      </p>
                      <p className="text-[12px] text-ink-muted">
                        {formatRole(u.role_code)} · terkunci setelah 5x gagal
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    loading={unlockingId === u.id}
                    onClick={() => void handleUnlock(u.id)}
                  >
                    Buka kunci
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Login gagal terbaru */}
        <Card
          title="Login gagal terbaru"
          count={failedLogins.length}
          linkLabel="Log Aktivitas →"
          linkTo="/log-aktivitas"
        >
          {failedLogins.length === 0 ? (
            <p className="px-4 py-5 text-[13px] text-ink-muted">
              Belum ada catatan login gagal.
            </p>
          ) : (
            <ul className="divide-y divide-line-table">
              {failedLogins.map((log) => (
                <li
                  key={log.id}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-[13px] font-semibold text-ink">
                      {log.username}
                    </p>
                    <p className="text-[12px] text-ink-muted">
                      {log.user_id ? 'Password salah' : 'Akun tidak ada'} ·{' '}
                      {log.ip_address}
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] text-ink-muted">
                    {formatDateTime(log.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function BerandaPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  if (loading || !user) {
    return (
      <div className="border border-line bg-surface p-8 text-center text-sm text-ink-muted">
        Memuat ringkasan beranda...
      </div>
    );
  }

  if (user.role_code === 'PIMPINAN') return <BerandaPimpinan />;
  if (user.role_code === 'MARKETING') return <BerandaMarketing />;
  if (user.role_code === 'PPIC') return <BerandaPPIC />;
  if (user.role_code === 'SPV') return <BerandaSupervisor />;
  if (user.role_code === 'QC') return <BerandaQC />;

  const quickMenus = (user.menus ?? []).filter((m) => m.path !== '/beranda');

  return (
    <div>
      <PageHeader
        title={`${getGreeting()}, ${user.full_name}`}
        action={
          <span className="text-[12.5px] text-ink-muted">
            {formatTodayIndo()}
          </span>
        }
      />

      {user.role_code === 'ADMIN' ? (
        <AdminBeranda />
      ) : (
        <Card
          title={`Menu ${formatRole(user.role_code)}`}
          count={quickMenus.length}
          bodyClassName="p-4"
        >
          <div className="flex flex-wrap gap-2">
            {quickMenus.map((item, idx) => (
              <Button
                key={item.path}
                variant={idx === 0 ? 'primary' : 'secondary'}
                onClick={() => navigate(item.path)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}