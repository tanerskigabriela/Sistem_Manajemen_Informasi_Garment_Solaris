import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Select,
  Table,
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

/**
 * SCR-21: Riwayat Login Saya (FSD-2.19, Mockup Figma FSD-18.png).
 */
export default function LoginHistoryPage() {
  const [items, setItems] = useState<LoginHistoryRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);
  const [days, setDays] = useState<7 | 30 | 90>(30);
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
        <span className="whitespace-nowrap text-xs text-ink">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: 'action_type',
      header: 'Kejadian',
      render: (row) => <Badge status={row.action_type} />,
    },
    {
      key: 'device',
      header: 'Perangkat / Browser',
      render: (row) => (
        <div className="max-w-md">
          <p className="truncate text-xs text-ink" title={row.device ?? '-'}>
            {row.device || '-'}
          </p>
          {row.ip_address && (
            <p className="font-mono text-[11px] text-ink-muted">
              {row.ip_address}
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">
          Riwayat Login Saya
        </h1>
        <p className="mt-1 text-[13px] font-medium text-ink-muted">
          SCR-21 · Hanya menampilkan aktivitas akun Anda sendiri
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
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
        </div>

        <Table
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

        <Alert
          variant="info"
          message="Bila ada login yang tidak Anda kenali, segera hubungi Administrator Sistem."
        />
      </section>
    </div>
  );
}