import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
} from '../../components/ui';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';
import { smbdGet, smbdPost, useOptions } from './smbdApi';
import { SmbdTabsPage } from './SmbdTabsPage';

interface JournalRow {
  id: string;
  journal_no: string;
  journal_date: string;
  description: string;
  reference_type: string | null;
  reference_no: string | null;
  created_by_name: string;
  total_debit: number;
}

interface JournalDetail extends JournalRow {
  lines: Array<{
    line_no: number;
    account_code: string;
    account_name: string;
    debit: number;
    credit: number;
  }>;
}

interface AccountRow {
  account_code: string;
  parent_code: string | null;
  account_name: string;
  account_type: string;
  depth: number;
}

interface TrialBalanceRow {
  account_code: string;
  account_name: string;
  account_type: string;
  total_debit: number;
  total_credit: number;
  balance: number;
}

const fmtNum = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n ?? 0));

function JurnalListTab() {
  const [rows, setRows] = useState<JournalRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    current_page: 1,
    per_page: 20,
    total: 0,
    last_page: 1,
  });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [detail, setDetail] = useState<JournalDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [journalDate, setJournalDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [description, setDescription] = useState('');
  const [referenceType, setReferenceType] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [lines, setLines] = useState<Array<{ account_code: string; debit: string; credit: string }>>([
    { account_code: '', debit: '', credit: '' },
    { account_code: '', debit: '', credit: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { options: accountOptions } = useOptions('accounts');

  const loadJournals = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (q.trim()) params.q = q.trim();
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await smbdGet<JournalRow[]>('/journals', params);
      setRows(res.data ?? []);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, q, from, to]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadJournals(), 200);
    return () => window.clearTimeout(t);
  }, [loadJournals]);

  const openDetail = async (id: string) => {
    try {
      const res = await smbdGet<JournalDetail>(`/journals/${id}`);
      setDetail(res.data);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    }
  };

  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isBalanced =
    lines.length >= 2 &&
    totalDebit > 0 &&
    Math.abs(totalDebit - totalCredit) < 0.005;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const payload = {
        journal_date: journalDate,
        description,
        reference_type: referenceType || null,
        reference_no: referenceNo || null,
        lines: lines.map((l) => ({
          account_code: l.account_code,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
        })),
      };
      const res = await smbdPost<{ journal_id: string; journal_no: string }>('/journals', payload);
      setCreateOpen(false);
      setSuccessMsg(res.message ?? `Jurnal ${res.data.journal_no} tersimpan.`);
      setDescription('');
      setReferenceType('');
      setReferenceNo('');
      setLines([
        { account_code: '', debit: '', credit: '' },
        { account_code: '', debit: '', credit: '' },
      ]);
      await loadJournals();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}
      {successMsg && <Alert variant="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari no. jurnal / keterangan..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            containerClassName="min-w-[220px]"
          />
          <Input
            label="Dari"
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label="Sampai"
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
        >
          + Posting Jurnal
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">No. Jurnal</th>
              <th className="border-b border-line px-3 py-2.5">Tanggal</th>
              <th className="border-b border-line px-3 py-2.5">Keterangan</th>
              <th className="border-b border-line px-3 py-2.5">Referensi</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Total Debit</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-ink-muted">
                  Memuat jurnal...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-ink-muted">
                  Belum ada jurnal.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-mono font-semibold">{r.journal_no}</td>
                  <td className="px-3 py-2">{r.journal_date.slice(0, 10)}</td>
                  <td className="px-3 py-2">{r.description}</td>
                  <td className="px-3 py-2 text-xs text-ink-muted">
                    {r.reference_type || r.reference_no
                      ? `${r.reference_type ?? ''} ${r.reference_no ?? ''}`.trim()
                      : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.total_debit)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="secondary" onClick={() => void openDetail(r.id)}>
                      Detail
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>
          Total {meta.total} jurnal — Halaman {meta.current_page} dari {meta.last_page}
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            Sebelumnya
          </Button>
          <Button size="sm" variant="secondary" disabled={page >= meta.last_page || loading} onClick={() => setPage((p) => p + 1)}>
            Berikutnya
          </Button>
        </div>
      </div>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Detail Jurnal ${detail?.journal_no ?? ''}`} size="lg">
        {detail && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 text-xs text-ink-muted">
              <div>Tanggal: <strong className="text-ink">{detail.journal_date.slice(0, 10)}</strong></div>
              <div>Dibuat oleh: <strong className="text-ink">{detail.created_by_name}</strong></div>
              <div className="col-span-2">Keterangan: <strong className="text-ink">{detail.description}</strong></div>
            </div>
            <table className="w-full border-collapse border border-line text-left text-[13px]">
              <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
                <tr>
                  <th className="border-b border-line px-3 py-2">Akun</th>
                  <th className="border-b border-line px-3 py-2 text-right">Debit</th>
                  <th className="border-b border-line px-3 py-2 text-right">Kredit</th>
                </tr>
              </thead>
              <tbody>
                {detail.lines.map((l) => (
                  <tr key={l.line_no} className="border-b border-line">
                    <td className="px-3 py-2 font-mono text-xs">
                      {l.account_code} — {l.account_name}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(l.debit)}</td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(l.credit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Posting Jurnal Umum (sp_post_journal)"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={!isBalanced}
              type="submit"
              form="journal-create-form"
            >
              Simpan Jurnal
            </Button>
          </>
        }
      >
        <form id="journal-create-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Tanggal Jurnal"
              type="date"
              required
              value={journalDate}
              onChange={(e) => setJournalDate(e.target.value)}
            />
            <Input
              label="Keterangan"
              required
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Input
              label="Tipe Referensi (opsional)"
              maxLength={20}
              value={referenceType}
              onChange={(e) => setReferenceType(e.target.value)}
            />
            <Input
              label="No. Referensi (opsional)"
              maxLength={30}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-ink-muted">Baris Jurnal</span>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                onClick={() =>
                  setLines((prev) => [...prev, { account_code: '', debit: '', credit: '' }])
                }
              >
                + Tambah Baris
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-5">
                  <Select
                    label={idx === 0 ? 'Akun' : undefined}
                    required
                    value={line.account_code}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLines((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, account_code: v } : item)),
                      );
                    }}
                    placeholder="-- Pilih Akun --"
                    options={accountOptions}
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label={idx === 0 ? 'Debit' : undefined}
                    type="number"
                    min={0}
                    step="any"
                    value={line.debit}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLines((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, debit: v, credit: v ? '0' : item.credit } : item,
                        ),
                      );
                    }}
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label={idx === 0 ? 'Kredit' : undefined}
                    type="number"
                    min={0}
                    step="any"
                    value={line.credit}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLines((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, credit: v, debit: v ? '0' : item.debit } : item,
                        ),
                      );
                    }}
                  />
                </div>
                <div className="col-span-1">
                  {lines.length > 2 && (
                    <Button
                      size="sm"
                      variant="danger"
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      ×
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
            <div className="space-x-4 font-mono">
              <span>Total Debit: <strong>{fmtNum(totalDebit)}</strong></span>
              <span>Total Kredit: <strong>{fmtNum(totalCredit)}</strong></span>
            </div>
            <Badge tone={isBalanced ? 'success' : 'warning'}>
              {isBalanced ? 'Seimbang' : 'Belum Seimbang'}
            </Badge>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

function CoaTab() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    smbdGet<AccountRow[]>('/accounts')
      .then((res) => setRows(res.data ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Kode Akun</th>
              <th className="border-b border-line px-3 py-2.5">Nama Akun</th>
              <th className="border-b border-line px-3 py-2.5">Tipe</th>
              <th className="border-b border-line px-3 py-2.5">Induk</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                  Memuat COA...
                </td>
              </tr>
            ) : (
              rows.map((a) => (
                <tr key={a.account_code} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-mono font-semibold">{a.account_code}</td>
                  <td className="px-3 py-2" style={{ paddingLeft: `${12 + a.depth * 20}px` }}>
                    {a.account_name}
                  </td>
                  <td className="px-3 py-2"><Badge tone="neutral">{a.account_type}</Badge></td>
                  <td className="px-3 py-2 font-mono text-xs text-ink-muted">{a.parent_code ?? '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function TrialBalanceTab() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<TrialBalanceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = {};
      if (from) params.from = from;
      if (to) params.to = to;
      const res = await smbdGet<TrialBalanceRow[]>('/trial-balance', params);
      setRows(res.data ?? []);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const sumDebit = rows.reduce((s, r) => s + Number(r.total_debit), 0);
  const sumCredit = rows.reduce((s, r) => s + Number(r.total_credit), 0);

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <Input label="Dari Tanggal" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input label="Sampai Tanggal" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Kode</th>
              <th className="border-b border-line px-3 py-2.5">Nama Akun</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Debit</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Kredit</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-ink-muted">Memuat neraca saldo...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-ink-muted">Belum ada mutasi akun.</td>
              </tr>
            ) : (
              <>
                {rows.map((r) => (
                  <tr key={r.account_code} className="border-b border-line">
                    <td className="px-3 py-2 font-mono">{r.account_code}</td>
                    <td className="px-3 py-2">{r.account_name}</td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(r.total_debit)}</td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(r.total_credit)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{fmtNum(r.balance)}</td>
                  </tr>
                ))}
                <tr className="bg-strip font-bold">
                  <td colSpan={2} className="px-3 py-2">TOTAL</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(sumDebit)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(sumCredit)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(sumDebit - sumCredit)}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function JurnalPage() {
  return (
    <SmbdTabsPage
      title="Jurnal & Akuntansi"
      description="Posting jurnal umum via stored procedure, lihat daftar akun (COA), dan neraca saldo."
      tabs={[
        { id: 'journals', label: 'Jurnal Umum', content: <JurnalListTab /> },
        { id: 'accounts', label: 'Daftar Akun (COA)', content: <CoaTab /> },
        { id: 'trial-balance', label: 'Neraca Saldo', content: <TrialBalanceTab /> },
      ]}
    />
  );
}
