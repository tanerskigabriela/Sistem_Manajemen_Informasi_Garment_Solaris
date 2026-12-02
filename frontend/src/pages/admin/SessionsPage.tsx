import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Input,
  Modal,
  Select,
  Table,
  type SelectOption,
  type TableColumn,
} from '../../components/ui';
import {
  fetchSessions,
  terminateSession,
  type ActiveSessionRecord,
} from '../../lib/api/admin';
import { formatDateTime, formatRole } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta, RoleCode } from '../../types/api';

const FILTER_ROLE_OPTIONS: SelectOption[] = [
  { value: '', label: 'Semua peran' },
  { value: 'ADMIN', label: 'Administrator Sistem' },
  { value: 'PIMPINAN', label: 'Pimpinan' },
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'PPIC', label: 'PPIC' },
  { value: 'SPV', label: 'Supervisor' },
  { value: 'QC', label: 'Quality Control' },
  { value: 'SUPERADMIN', label: 'Super Admin' },
];

/**
 * SCR-22: Sesi Aktif (khusus ADMIN).
 */
export default function SessionsPage() {
  const [sessions, setSessions] = useState<ActiveSessionRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Modal konfirmasi akhiri sesi
  const [terminateTarget, setTerminateTarget] =
    useState<ActiveSessionRecord | null>(null);
  const [terminateError, setTerminateError] = useState<string | null>(null);
  const [submittingTerminate, setSubmittingTerminate] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSessions({
        page,
        per_page: 20,
        q: appliedSearch || undefined,
        role_code: (filterRole || undefined) as RoleCode | undefined,
      });
      setSessions(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch, filterRole]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  function openTerminateModal(row: ActiveSessionRecord) {
    setTerminateTarget(row);
    setTerminateError(null);
  }

  async function handleConfirmTerminate() {
    if (!terminateTarget) return;
    setTerminateError(null);
    setSubmittingTerminate(true);
    try {
      await terminateSession(terminateTarget.session_id);
      setTerminateTarget(null);
      setSuccessMessage(
        `Sesi milik "${terminateTarget.username}" berhasil diakhiri.`,
      );
      await loadSessions();
    } catch (err) {
      setTerminateError(parseApiError(err).message);
    } finally {
      setSubmittingTerminate(false);
    }
  }

  const columns: TableColumn<ActiveSessionRecord>[] = [
    {
      key: 'user',
      header: 'Pengguna',
      render: (row) => (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{row.full_name}</span>
            {row.is_current && <Badge status="AKTIF">Sesi Anda</Badge>}
          </div>
          <p className="font-mono text-xs text-ink-muted">@{row.username}</p>
        </div>
      ),
    },
    {
      key: 'role_code',
      header: 'Peran',
      render: (row) => <span>{formatRole(row.role_code)}</span>,
    },
    {
      key: 'device',
      header: 'Perangkat & IP',
      render: (row) => (
        <div className="max-w-xs">
          <p className="truncate text-xs text-ink" title={row.device ?? '-'}>
            {row.device || '-'}
          </p>
          <p className="font-mono text-[11px] text-ink-muted">
            {row.ip_address || '-'}
          </p>
        </div>
      ),
    },
    {
      key: 'login_at',
      header: 'Waktu Login',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-ink-muted">
          {formatDateTime(row.login_at)}
        </span>
      ),
    },
    {
      key: 'last_activity_at',
      header: 'Aktivitas Terakhir',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-ink-muted">
          {formatDateTime(row.last_activity_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      render: (row) => {
        if (row.is_current) {
          return <span className="text-xs text-ink-muted">Sesi aktif Anda</span>;
        }
        if (row.role_code === 'SUPERADMIN') {
          return <span className="text-xs text-ink-muted">Terkunci sistem</span>;
        }
        return (
          <button
            type="button"
            onClick={() => openTerminateModal(row)}
            className="cursor-pointer text-xs font-bold text-danger underline decoration-danger underline-offset-2 hover:text-danger-hover"
          >
            Akhiri Sesi
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">
            Sesi Aktif
          </h1>
          <p className="mt-1 text-[13px] font-medium text-ink-muted">
            SCR-22 · Pantau sesi login pengguna yang sedang aktif dan akhiri
            sesi bila diperlukan
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadSessions()}
          disabled={loading}
        >
          Muat Ulang
        </Button>
      </div>

      {successMessage && (
        <Alert
          variant="success"
          message={successMessage}
          onClose={() => setSuccessMessage(null)}
        />
      )}

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-wrap items-end gap-2.5"
        >
          <Input
            label="Cari"
            placeholder="Nama / username / IP / perangkat..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            containerClassName="w-64"
          />
          <Select
            label="Peran"
            options={FILTER_ROLE_OPTIONS}
            value={filterRole}
            onChange={(e) => {
              setFilterRole(e.target.value);
              setPage(1);
            }}
            containerClassName="w-48"
          />
          <Button type="submit" size="md" variant="secondary">
            Terapkan
          </Button>
        </form>

        <Table
          columns={columns}
          data={sessions}
          rowKey={(row) => row.session_id}
          loading={loading}
          error={error}
          onRetry={() => void loadSessions()}
          emptyMessage="Tidak ada sesi aktif yang sesuai filter."
          meta={meta}
          onPageChange={setPage}
        />
      </section>

      <Modal
        open={Boolean(terminateTarget)}
        onClose={() => setTerminateTarget(null)}
        title="Akhiri Sesi Pengguna?"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setTerminateTarget(null)}
              disabled={submittingTerminate}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              loading={submittingTerminate}
              onClick={() => void handleConfirmTerminate()}
            >
              Ya, Akhiri Sesi
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-ink">
          {terminateError && <Alert variant="danger" message={terminateError} />}
          <p>
            Sesi login milik{' '}
            <span className="font-semibold">
              {terminateTarget?.full_name} (@{terminateTarget?.username})
            </span>{' '}
            akan segera diakhiri. Pengguna tersebut harus login kembali untuk
            mengakses sistem.
          </p>
        </div>
      </Modal>
    </div>
  );
}