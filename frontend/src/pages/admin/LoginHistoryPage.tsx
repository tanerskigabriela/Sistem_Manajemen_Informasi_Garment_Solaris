import { useCallback, useEffect, useState } from 'react';
import {
  DataTable,
  PageHeader,
  Select,
  StatusBadge,
  type SelectOption,
  type TableColumn,
} from '../../components/ui';
import {
  fetchMyLoginHistory,
  type LoginHistoryRecord,
} from '../../lib/api/admin';
import { formatDateTime } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';

const PERIOD_OPTIONS: SelectOption[] = [
  { value: '7', label: '7 hari terakhir' },
  { value: '30', label: '30 hari terakhir' },
  { value: '90', label: '90 hari terakhir' },
];

export default function LoginHistoryPage() {
  const [items, setItems] = useState<LoginHistoryRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMyLoginHistory({ days, page, per_page: 20 });
      setItems(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [days, page]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const columns: TableColumn<LoginHistoryRecord>[] = [
    {
      key: 'created_at',
      header: 'Waktu',
      render: (row) => (
        <span className="whitespace-nowrap text-[12.5px] text-ink">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: 'action_type',
      header: 'Kejadian',
      render: (row) => <StatusBadge status={row.action_type} />,
    },
    {
      key: 'device',
      header: 'Perangkat / Browser',
      render: (row) => (
        <span className="text-[13px] text-ink" title={row.device ?? '-'}>
          {row.device || '-'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Riwayat Login Saya"
        subtitle="Dibuka dari menu profil di kanan atas"
      />

      <Select
        label="Periode"
        options={PERIOD_OPTIONS}
        value={String(days)}
        onChange={(e) => {
          setDays(Number(e.target.value) as 7 | 30 | 90);
          setPage(1);
        }}
        containerClassName="w-52"
      />

      <DataTable
        columns={columns}
        data={items}
        rowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void loadHistory()}
        emptyMessage="Belum ada riwayat login pada periode ini."
        meta={meta}
        onPageChange={setPage}
      />
    </div>
  );
}