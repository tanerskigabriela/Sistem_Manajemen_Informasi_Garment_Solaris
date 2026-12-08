import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  DataTable,
  PageHeader,
  Select,
  StatusBadge,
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

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchNotifications({
        page,
        per_page: 20,
        unread: filterUnread === '' ? undefined : filterUnread === 'true',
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
        <span className="whitespace-nowrap text-[12.5px] text-ink-muted">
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
      render: (row) => (
        <StatusBadge tone={row.is_read ? 'neutral' : 'warning'}>
          {row.is_read ? 'Sudah dibaca' : 'Belum dibaca'}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifikasi"
        subtitle="Dibuka dari ikon lonceng di kanan atas"
      />

      {actionError && (
        <Alert
          variant="danger"
          message={actionError}
          onClose={() => setActionError(null)}
        />
      )}

      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Filter"
          options={FILTER_OPTIONS}
          value={filterUnread}
          onChange={(e) => {
            setFilterUnread(e.target.value);
            setPage(1);
          }}
          containerClassName="w-52"
        />
        <Button
          variant="secondary"
          loading={markingAll}
          disabled={unreadCount === 0}
          onClick={() => void handleMarkAllRead()}
        >
          Tandai semua dibaca
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        onRowClick={(row) => void handleOpen(row)}
        loading={loading}
        error={error}
        onRetry={() => void loadNotifications()}
        emptyMessage="Belum ada notifikasi."
        meta={meta}
        onPageChange={setPage}
      />
    </div>
  );
}