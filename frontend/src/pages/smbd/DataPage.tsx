import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Input, PageHeader } from '../../components/ui';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';
import { smbdGet } from './smbdApi';

interface TableItem {
  name: string;
  kind: 'TABLE' | 'VIEW';
  row_count: number | null;
}

interface TableGroup {
  group: string;
  items: TableItem[];
}

interface TableDataPayload {
  name: string;
  kind: 'TABLE' | 'VIEW';
  columns: Array<{ name: string; type: string }>;
  rows: Record<string, unknown>[];
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
    return val.replace('T', ' ').slice(0, 19);
  }
  return String(val);
}

export default function DataPage() {
  const [groups, setGroups] = useState<TableGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [groupsError, setGroupsError] = useState<string | null>(null);

  const [selected, setSelected] = useState<string>('');
  const [tableFilter, setTableFilter] = useState('');

  const [tableData, setTableData] = useState<TableDataPayload | null>(null);
  const [meta, setMeta] = useState<PaginationMeta>({
    current_page: 1,
    per_page: 20,
    total: 0,
    last_page: 1,
  });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingGroups(true);
    smbdGet<TableGroup[]>('/tables')
      .then((res) => {
        if (!active) return;
        const list = res.data ?? [];
        setGroups(list);
        const first = list[0]?.items[0]?.name ?? '';
        if (first) setSelected(first);
      })
      .catch((err) => {
        if (active) setGroupsError(parseApiError(err).message);
      })
      .finally(() => {
        if (active) setLoadingGroups(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadTable = useCallback(async () => {
    if (!selected) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (q.trim()) params.q = q.trim();
      const res = await smbdGet<TableDataPayload>(`/tables/${encodeURIComponent(selected)}`, params);
      setTableData(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setDataError(parseApiError(err).message);
    } finally {
      setLoadingData(false);
    }
  }, [selected, page, q]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadTable();
    }, 200);
    return () => window.clearTimeout(t);
  }, [loadTable]);

  const filteredGroups = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) =>
        i.name.toLowerCase().includes(tableFilter.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Penampil Data"
        subtitle="Telusuri isi tabel dan view pada schema garment (hanya baca, kolom sensitif disamarkan)."
      />

      {groupsError && <Alert variant="danger" message={groupsError} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-3 space-y-3 max-h-[75vh] overflow-y-auto">
          <Input
            placeholder="Filter nama tabel..."
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
          />
          {loadingGroups ? (
            <p className="text-xs text-ink-muted py-4 text-center">Memuat daftar tabel...</p>
          ) : (
            <div className="space-y-4">
              {filteredGroups.map((g) => (
                <div key={g.group} className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted px-1">
                    {g.group}
                  </div>
                  <div className="space-y-0.5">
                    {g.items.map((item) => {
                      const active = item.name === selected;
                      return (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => {
                            setSelected(item.name);
                            setPage(1);
                            setQ('');
                          }}
                          className={[
                            'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer border',
                            active
                              ? 'bg-brand text-white border-brand font-semibold'
                              : 'bg-surface text-ink border-transparent hover:bg-strip',
                          ].join(' ')}
                        >
                          <span className="truncate font-mono">{item.name}</span>
                          <span className="flex items-center gap-1 shrink-0">
                            {item.kind === 'VIEW' ? (
                              <Badge tone={active ? 'neutral' : 'info'}>VIEW</Badge>
                            ) : (
                              <span
                                className={[
                                  'text-[11px] font-mono',
                                  active ? 'text-white/80' : 'text-ink-muted',
                                ].join(' ')}
                              >
                                {item.row_count ?? 0}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-9 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold font-mono text-ink">
                {selected ? `garment.${selected}` : 'Pilih tabel'}
              </h2>
              {tableData?.kind === 'VIEW' && <Badge tone="info">VIEW</Badge>}
            </div>
            <Input
              placeholder="Cari di kolom teks..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              containerClassName="min-w-[240px]"
            />
          </div>

          {dataError && <Alert variant="danger" message={dataError} />}

          <div className="overflow-x-auto border border-line">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead className="bg-strip text-[11px] font-bold uppercase text-ink-muted">
                <tr>
                  {(tableData?.columns ?? []).map((col) => (
                    <th
                      key={col.name}
                      className="border-b border-line px-3 py-2 whitespace-nowrap font-mono"
                    >
                      {col.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loadingData ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, tableData?.columns.length ?? 1)}
                      className="px-3 py-8 text-center text-ink-muted"
                    >
                      Memuat data...
                    </td>
                  </tr>
                ) : !tableData || tableData.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, tableData?.columns.length ?? 1)}
                      className="px-3 py-8 text-center text-ink-muted"
                    >
                      Tidak ada baris data.
                    </td>
                  </tr>
                ) : (
                  tableData.rows.map((row, idx) => (
                    <tr key={idx} className="border-b border-line hover:bg-strip/40">
                      {tableData.columns.map((col) => (
                        <td
                          key={col.name}
                          className="px-3 py-2 align-top whitespace-nowrap max-w-[280px] truncate"
                          title={formatCellValue(row[col.name])}
                        >
                          {formatCellValue(row[col.name])}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              Total {meta.total} baris — Halaman {meta.current_page} dari {meta.last_page}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1 || loadingData}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= meta.last_page || loadingData}
                onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
