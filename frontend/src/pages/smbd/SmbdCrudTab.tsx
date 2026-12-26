import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Select,
} from '../../components/ui';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';
import {
  buildRowKey,
  smbdDelete,
  smbdGet,
  smbdPatch,
  smbdPost,
  useOptions,
  type CrudColumn,
  type CrudConfig,
} from './smbdApi';

interface OptionSelectFieldProps {
  col: CrudColumn;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  error?: string;
}

function OptionSelectField({
  col,
  value,
  onChange,
  disabled,
  error,
}: OptionSelectFieldProps) {
  const { options, loading } = useOptions(col.options);
  return (
    <Select
      label={col.label}
      required={col.required}
      disabled={disabled || loading}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={loading ? 'Memuat pilihan...' : `-- Pilih ${col.label} --`}
      options={options}
      error={error}
    />
  );
}

function FilterSelect({
  col,
  value,
  onChange,
}: {
  col: CrudColumn;
  value: string;
  onChange: (val: string) => void;
}) {
  const { options } = useOptions(col.options);
  const items = col.enum
    ? col.enum.map((v) => ({ value: v, label: v }))
    : options;

  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={`Semua ${col.label}`}
      options={items}
      containerClassName="min-w-[180px]"
    />
  );
}

export interface SmbdCrudTabProps {
  config: CrudConfig;
  note?: string;
  footer?: ReactNode;
}

export function SmbdCrudTab({ config, note, footer }: SmbdCrudTabProps) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    current_page: 1,
    per_page: 20,
    total: 0,
    last_page: 1,
  });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(
    null,
  );
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deletingRow, setDeletingRow] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleColumns = useMemo(
    () => config.columns.filter((c) => !c.hideInList && !c.auto),
    [config.columns],
  );
  const formColumns = useMemo(
    () => config.columns.filter((c) => !c.auto),
    [config.columns],
  );
  const filterColumns = useMemo(
    () =>
      (config.filters ?? [])
        .map((name) => config.columns.find((c) => c.name === name))
        .filter((c): c is CrudColumn => Boolean(c)),
    [config.columns, config.filters],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (q.trim()) params.q = q.trim();
      for (const [k, v] of Object.entries(filters)) {
        if (v) params[k] = v;
      }
      const res = await smbdGet<Record<string, unknown>[]>(config.path, params);
      setRows(res.data ?? []);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [config.path, page, q, filters]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const openCreate = () => {
    const init: Record<string, unknown> = {};
    for (const col of formColumns) {
      init[col.name] = col.type === 'bit' ? false : '';
    }
    setEditingRow(null);
    setFormValues(init);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, unknown>) => {
    const init: Record<string, unknown> = {};
    for (const col of formColumns) {
      const raw = row[col.name];
      if (col.type === 'bit') {
        init[col.name] = Boolean(raw);
      } else if (col.type === 'date' && typeof raw === 'string') {
        init[col.name] = raw.slice(0, 10);
      } else if (col.type === 'time' && typeof raw === 'string') {
        init[col.name] = raw.includes('T') ? raw.slice(11, 16) : raw.slice(0, 5);
      } else {
        init[col.name] = raw ?? '';
      }
    }
    setEditingRow(row);
    setFormValues(init);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const payload: Record<string, unknown> = {};
      for (const col of formColumns) {
        if (
          col.computed ||
          (editingRow &&
            (col.readOnlyOnEdit || config.pk.includes(col.name)))
        ) {
          continue;
        }
        const v = formValues[col.name];
        if (col.type === 'bit') {
          payload[col.name] = Boolean(v);
        } else if (v === '' || v === undefined) {
          payload[col.name] = null;
        } else if (col.type === 'int' || col.type === 'decimal') {
          payload[col.name] = Number(v);
        } else {
          payload[col.name] = v;
        }
      }

      if (editingRow) {
        const key = buildRowKey(editingRow, config.pk);
        await smbdPatch(`${config.path}/${key}`, payload);
      } else {
        await smbdPost(config.path, payload);
      }

      setModalOpen(false);
      await loadData();
    } catch (err) {
      const parsed = parseApiError(err);
      setFieldErrors(toFieldErrorMap(parsed.errors));
      setFormError(parsed.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: Record<string, unknown>) => {
    setErrorMsg(null);
    try {
      const key = buildRowKey(row, config.pk);
      await smbdPatch(`${config.path}/${key}/active`, {
        is_active: !Boolean(row.is_active),
      });
      await loadData();
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingRow) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      const key = buildRowKey(deletingRow, config.pk);
      await smbdDelete(`${config.path}/${key}`);
      setDeletingRow(null);
      await loadData();
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
      setDeletingRow(null);
    } finally {
      setDeleting(false);
    }
  };

  const renderCell = (col: CrudColumn, row: Record<string, unknown>) => {
    const val = row[col.displayField ?? col.name];
    if (col.name === 'is_active') {
      return (
        <Badge tone={val ? 'success' : 'neutral'}>
          {val ? 'Aktif' : 'Nonaktif'}
        </Badge>
      );
    }
    if (col.type === 'bit') {
      return (
        <Badge tone={val ? 'success' : 'neutral'}>{val ? 'Ya' : 'Tidak'}</Badge>
      );
    }
    if (col.type === 'date' && typeof val === 'string') {
      return val.slice(0, 10);
    }
    if (col.type === 'time' && typeof val === 'string') {
      return val.includes('T') ? val.slice(11, 16) : val.slice(0, 5);
    }
    if (val === null || val === undefined || val === '') return '—';
    return String(val);
  };

  return (
    <Card className="space-y-4">
      {note && <Alert variant="info" message={note} />}
      {errorMsg && (
        <Alert
          variant="danger"
          message={errorMsg}
          onClose={() => setErrorMsg(null)}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari data..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            containerClassName="min-w-[220px]"
          />
          {filterColumns.map((col) => (
            <FilterSelect
              key={col.name}
              col={col}
              value={filters[col.name] ?? ''}
              onChange={(val) => {
                setFilters((prev) => ({ ...prev, [col.name]: val }));
                setPage(1);
              }}
            />
          ))}
        </div>

        {config.allowCreate && (
          <Button variant="primary" onClick={openCreate}>
            + Tambah
          </Button>
        )}
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              {visibleColumns.map((col) => (
                <th
                  key={col.name}
                  className="border-b border-line px-3 py-2.5 whitespace-nowrap"
                >
                  {col.label}
                </th>
              ))}
              {config.softDelete === 'is_active' &&
                !visibleColumns.some((c) => c.name === 'is_active') && (
                  <th className="border-b border-line px-3 py-2.5">Status</th>
                )}
              {(config.allowUpdate ||
                config.allowDelete ||
                config.softDelete) && (
                <th className="border-b border-line px-3 py-2.5 text-right">
                  Aksi
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + 2}
                  className="px-3 py-6 text-center text-ink-muted"
                >
                  Memuat data...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleColumns.length + 2}
                  className="px-3 py-6 text-center text-ink-muted"
                >
                  Belum ada data.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const rowKey = buildRowKey(row, config.pk);
                return (
                  <tr
                    key={rowKey}
                    className="border-b border-line hover:bg-strip/40"
                  >
                    {visibleColumns.map((col) => (
                      <td key={col.name} className="px-3 py-2 align-top">
                        {renderCell(col, row)}
                      </td>
                    ))}
                    {config.softDelete === 'is_active' &&
                      !visibleColumns.some((c) => c.name === 'is_active') && (
                        <td className="px-3 py-2 align-top">
                          <Badge tone={row.is_active ? 'success' : 'neutral'}>
                            {row.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                      )}
                    {(config.allowUpdate ||
                      config.allowDelete ||
                      config.softDelete) && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {config.allowUpdate && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEdit(row)}
                            >
                              Ubah
                            </Button>
                          )}
                          {config.softDelete === 'is_active' && (
                            <Button
                              size="sm"
                              variant="soft"
                              onClick={() => void handleToggleActive(row)}
                            >
                              {row.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                          )}
                          {config.allowDelete && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => setDeletingRow(row)}
                            >
                              Hapus
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>
          Total {meta.total} data — Halaman {meta.current_page} dari{' '}
          {meta.last_page}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Sebelumnya
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= meta.last_page || loading}
            onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
          >
            Berikutnya
          </Button>
        </div>
      </div>

      {footer && <div className="pt-2 border-t border-line">{footer}</div>}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          editingRow
            ? `Ubah ${config.title ?? 'Data'}`
            : `Tambah ${config.title ?? 'Data'}`
        }
        size="lg"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={saving}
              type="submit"
              form="smbd-crud-form"
            >
              Simpan
            </Button>
          </>
        }
      >
        <form
          id="smbd-crud-form"
          onSubmit={handleSubmit}
          className="space-y-3.5"
        >
          {formError && <Alert variant="danger" message={formError} />}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {formColumns.map((col) => {
              const isLocked = Boolean(
                col.computed ||
                  (editingRow &&
                    (col.readOnlyOnEdit || config.pk.includes(col.name))),
              );
              const err = fieldErrors[col.name];
              const val = formValues[col.name];

              if (col.computed) {
                return (
                  <Input
                    key={col.name}
                    type="text"
                    label={`${col.label} (Otomatis)`}
                    disabled
                    value={editingRow ? String(val ?? '0') : ''}
                    placeholder="Dihitung otomatis oleh sistem"
                    error={err}
                  />
                );
              }

              if (col.options) {
                return (
                  <OptionSelectField
                    key={col.name}
                    col={col}
                    value={String(val ?? '')}
                    onChange={(nextVal) =>
                      setFormValues((prev) => ({
                        ...prev,
                        [col.name]: nextVal,
                      }))
                    }
                    disabled={isLocked}
                    error={err}
                  />
                );
              }

              if (col.enum && col.enum.length > 0) {
                return (
                  <Select
                    key={col.name}
                    label={col.label}
                    required={col.required}
                    disabled={isLocked}
                    value={String(val ?? '')}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        [col.name]: e.target.value,
                      }))
                    }
                    placeholder={`-- Pilih ${col.label} --`}
                    options={col.enum.map((v) => ({ value: v, label: v }))}
                    error={err}
                  />
                );
              }

              if (col.type === 'bit') {
                return (
                  <div key={col.name} className="flex items-end pb-2">
                    <Checkbox
                      label={col.label}
                      disabled={isLocked}
                      checked={Boolean(val)}
                      onChange={(e) =>
                        setFormValues((prev) => ({
                          ...prev,
                          [col.name]: e.target.checked,
                        }))
                      }
                      error={err}
                    />
                  </div>
                );
              }

              const inputType =
                col.type === 'int' || col.type === 'decimal'
                  ? 'number'
                  : col.type === 'date'
                    ? 'date'
                    : col.type === 'time'
                      ? 'time'
                      : 'text';

              return (
                <Input
                  key={col.name}
                  type={inputType}
                  step={col.type === 'decimal' ? 'any' : undefined}
                  min={col.min}
                  max={
                    col.type === 'int' || col.type === 'decimal'
                      ? col.max
                      : undefined
                  }
                  maxLength={col.type === 'string' ? col.max : undefined}
                  label={col.label}
                  required={col.required}
                  disabled={isLocked}
                  value={String(val ?? '')}
                  onChange={(e) =>
                    setFormValues((prev) => ({
                      ...prev,
                      [col.name]: e.target.value,
                    }))
                  }
                  error={err}
                />
              );
            })}
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deletingRow)}
        onClose={() => !deleting && setDeletingRow(null)}
        title="Konfirmasi Hapus"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeletingRow(null)}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              Ya, Hapus
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink">
          Yakin ingin menghapus data ini? Aksi ini tidak dapat dibatalkan.
        </p>
      </Modal>
    </Card>
  );
}
