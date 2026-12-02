import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Select,
  Table,
  type SelectOption,
  type TableColumn,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRecord,
} from '../../lib/api/admin';
import { formatDateTime } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';

const FILTER_OPTIONS: SelectOption[] = [
  { value: '', label: 'Semua notifikasi' },
  { value: 'true', label: 'Belum dibaca' },
  { value: 'false', label: 'Sudah dibaca' },
];

/**
 * SCR-24: Notifikasi (FSD-2.24, Mockup Figma FSD-21.png).
 */
export default function NotificationsPage() {
  const navigate = useNavigate();
  const { refreshMe } = useAuth();

  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [filterUnread, setFilterUnread] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotifications({
        page,
        per_page: 20,
        unread:
          filterUnread === '' ? undefined : filterUnread === 'true',
      });
      setItems(res.items);
      setUnreadCount(res.meta.unread_count);
      setMeta({
        current_page: res.meta.current_page,
        per_page: res.meta.per_page,
        total: res.meta.total,
        last_page: res.meta.last_page,
      });
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, filterUnread]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleOpen(row: NotificationRecord) {
    setActionError(null);
    setOpeningId(row.id);
    try {
      if (!row.is_read) {
        await markNotificationRead(row.id);
        await refreshMe();
      }
      if (row.link) {
        navigate(row.link);
      } else {
        await loadNotifications();
      }
    } catch (err) {
      setActionError(parseApiError(err).message);
    } finally {
      setOpeningId(null);
    }
  }

  async function handleMarkAllRead() {
    setActionError(null);
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      await Promise.all([loadNotifications(), refreshMe()]);
    } catch (err) {
      setActionError(parseApiError(err).message);
    } finally {
      setMarkingAll(false);
    }
  }

  const columns: TableColumn<NotificationRecord>[] = [
    {
      key: 'created_at',
      header: 'Waktu',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-ink-muted">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: 'message',
      header: 'Pesan',
      render: (row) => (
        <span className={row.is_read ? 'text-ink' : 'font-semibold text-ink'}>
          {row.message}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <Badge status={row.is_read ? 'DIBACA' : 'BARU'} />,
    },
        {
      key: 'action',
      header: '',
      render: (row) => {
        if (row.is_read && !row.link) {
          return <span className="text-xs text-ink-muted">—</span>;
        }
        return (
          <button
            type="button"
            disabled={openingId === row.id}
            onClick={() => void handleOpen(row)}
            className="cursor-pointer text-xs font-bold text-ink underline decoration-ink underline-offset-2 hover:text-brand hover:decoration-brand disabled:cursor-not-allowed disabled:opacity-50"
          >
            {openingId === row.id
              ? 'Membuka...'
              : row.link
                ? 'Buka'
                : 'Tandai dibaca'}
          </button>
        );
      },
    },
  ];
  
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">
          Notifikasi
        </h1>
        <p className="mt-1 text-[13px] font-medium text-ink-muted">
          SCR-24 · Daftar notifikasi milik pengguna
        </p>
      </div>

      {actionError && (
        <Alert
          variant="danger"
          message={actionError}
          onClose={() => setActionError(null)}
        />
      )}

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-base font-bold text-ink">
              {unreadCount} belum dibaca
            </p>
            <Button
              variant="secondary"
              size="sm"
              loading={markingAll}
              disabled={unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
            >
              Tandai semua dibaca
            </Button>
          </div>

          <Select
            label="Filter"
            options={FILTER_OPTIONS}
            value={filterUnread}
            onChange={(e) => {
              setFilterUnread(e.target.value);
              setPage(1);
            }}
            containerClassName="w-44"
          />
        </div>

        <Table
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={() => void loadNotifications()}
          emptyMessage="Belum ada notifikasi."
          meta={meta}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}