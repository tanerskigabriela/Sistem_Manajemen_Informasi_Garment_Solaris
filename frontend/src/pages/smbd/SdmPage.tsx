import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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
import { smbdGet, smbdPatch, smbdPost, useOptions, type CrudConfig } from './smbdApi';
import { SmbdCrudTab } from './SmbdCrudTab';
import { SmbdTabsPage } from './SmbdTabsPage';

const employeesConfig: CrudConfig = {
  path: 'employees',
  title: 'Karyawan',
  pk: ['id'],
  columns: [
    { name: 'nik', label: 'NIK', type: 'string', required: true, max: 16 },
    { name: 'full_name', label: 'Nama Lengkap', type: 'string', required: true, max: 100 },
    { name: 'birth_date', label: 'Tanggal Lahir', type: 'date', required: true, hideInList: true },
    { name: 'gender', label: 'JK', type: 'string', required: true, enum: ['L', 'P'] },
    {
      name: 'employee_type',
      label: 'Status Karyawan',
      type: 'string',
      required: true,
      enum: ['TETAP', 'KONTRAK', 'HARIAN', 'MAGANG', 'OUTSOURCING'],
    },
    { name: 'address', label: 'Alamat', type: 'string', required: true, max: 200, hideInList: true },
    { name: 'phone', label: 'Telepon', type: 'string', required: true, max: 20 },
    { name: 'email', label: 'Email', type: 'string', max: 100, hideInList: true },
    { name: 'npwp', label: 'NPWP', type: 'string', max: 20, hideInList: true },
    {
      name: 'ptkp_status',
      label: 'Status PTKP',
      type: 'string',
      required: true,
      enum: ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'],
    },
    { name: 'bpjs_health_no', label: 'No. BPJS Kesehatan', type: 'string', max: 20, hideInList: true },
    { name: 'bpjs_employment_no', label: 'No. BPJS Ketenagakerjaan', type: 'string', max: 20, hideInList: true },
    { name: 'bank_name', label: 'Bank', type: 'string', max: 50, hideInList: true },
    { name: 'account_no', label: 'No. Rekening', type: 'string', max: 30, hideInList: true },
    { name: 'division_id', label: 'Divisi', type: 'uuid', required: true, options: 'divisions', displayField: 'division_name' },
    { name: 'position_id', label: 'Jabatan', type: 'uuid', required: true, options: 'positions', displayField: 'position_name' },
    { name: 'shift_id', label: 'Shift', type: 'uuid', options: 'shifts', displayField: 'shift_name' },
    { name: 'join_date', label: 'Tgl Masuk', type: 'date', required: true },
    { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
  ],
  filters: ['employee_type', 'division_id'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
  softDelete: 'is_active',
};

const positionsConfig: CrudConfig = {
  path: 'positions',
  title: 'Jabatan',
  pk: ['id'],
  columns: [
    { name: 'position_name', label: 'Nama Jabatan', type: 'string', required: true, max: 60 },
    { name: 'position_level', label: 'Level', type: 'int', required: true, min: 1, max: 10 },
    { name: 'base_salary_min', label: 'Gaji Min', type: 'decimal', required: true, min: 0 },
    { name: 'base_salary_max', label: 'Gaji Maks', type: 'decimal', required: true, min: 0 },
    { name: 'position_allowance', label: 'Tunjangan Jabatan', type: 'decimal', required: true, min: 0 },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

const shiftsConfig: CrudConfig = {
  path: 'shifts',
  title: 'Shift',
  pk: ['id'],
  columns: [
    { name: 'shift_name', label: 'Nama Shift', type: 'string', required: true, max: 30 },
    { name: 'start_time', label: 'Jam Mulai', type: 'time', required: true },
    { name: 'end_time', label: 'Jam Selesai', type: 'time', required: true },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

const payrollSettingsConfig: CrudConfig = {
  path: 'payroll-settings',
  title: 'Pengaturan Penggajian',
  pk: ['id'],
  columns: [
    { name: 'valid_from', label: 'Berlaku Sejak', type: 'date', required: true },
    { name: 'hourly_divisor', label: 'Pembagi Upah Sejam', type: 'decimal', required: true, min: 1 },
    { name: 'ot_first_hour_mult', label: 'Lembur Jam 1', type: 'decimal', required: true, min: 0 },
    { name: 'ot_next_hour_mult', label: 'Lembur Berikut', type: 'decimal', required: true, min: 0 },
    { name: 'ot_max_hours_per_day', label: 'Maks Lembur/Hari', type: 'decimal', required: true, min: 0 },
    { name: 'meal_allowance_per_day', label: 'Makan/Hari', type: 'decimal', required: true, min: 0 },
    { name: 'transport_allowance_per_day', label: 'Transport/Hari', type: 'decimal', required: true, min: 0 },
    { name: 'bpjs_jht_pct', label: 'JHT (%)', type: 'decimal', required: true, min: 0, max: 100 },
    { name: 'bpjs_jp_pct', label: 'JP (%)', type: 'decimal', required: true, min: 0, max: 100 },
    { name: 'bpjs_jp_wage_cap', label: 'Batas Upah JP', type: 'decimal', required: true, min: 0 },
    { name: 'bpjs_health_pct', label: 'BPJS Kes (%)', type: 'decimal', required: true, min: 0, max: 100 },
    { name: 'bpjs_health_wage_cap', label: 'Batas Upah Kes', type: 'decimal', required: true, min: 0 },
    { name: 'working_days_per_month', label: 'Hari Kerja/Bln', type: 'int', required: true, min: 1, max: 31 },
    { name: 'is_assumption', label: 'Data Asumsi', type: 'bit' },
    { name: 'notes', label: 'Catatan', type: 'string', max: 250, hideInList: true },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

interface ContractRow {
  employee_id: string;
  employee_name: string;
  contract_seq: number;
  contract_type: string;
  contract_document_no: string;
  base_salary: number;
  start_date: string;
  finish_date: string | null;
  status: string;
}

interface SalaryRangeInfo {
  position_id: string;
  position_name: string;
  base_salary_min: number;
  base_salary_max: number;
  position_allowance: number;
}

function KontrakTab() {
  const [rows, setRows] = useState<ContractRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    current_page: 1,
    per_page: 20,
    total: 0,
    last_page: 1,
  });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [filterEmp, setFilterEmp] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<ContractRow | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [contractType, setContractType] = useState('PKWT');
  const [docNo, setDocNo] = useState('');
  const [baseSalary, setBaseSalary] = useState('');
  const [startDate, setStartDate] = useState('');
  const [finishDate, setFinishDate] = useState('');
  const [status, setStatus] = useState('AKTIF');
  const [salaryRange, setSalaryRange] = useState<SalaryRangeInfo | null>(null);
  const [loadingRange, setLoadingRange] = useState(false);
  const rangeReqIdRef = useRef(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { options: employeeOptions } = useOptions('employees');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (q.trim()) params.q = q.trim();
      if (filterEmp) params.employee_id = filterEmp;
      if (filterStatus) params.status = filterStatus;
      const res = await smbdGet<ContractRow[]>('/employment-contracts', params);
      setRows(res.data ?? []);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, q, filterEmp, filterStatus]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 200);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const fetchSalaryRange = async (empId: string, autoFillMin: boolean) => {
    const reqId = ++rangeReqIdRef.current;
    if (!empId) {
      setSalaryRange(null);
      setLoadingRange(false);
      return;
    }
    setLoadingRange(true);
    try {
      const res = await smbdGet<SalaryRangeInfo>(`/employees/${empId}/salary-range`);
      if (reqId !== rangeReqIdRef.current) return;
      setSalaryRange(res.data);
      if (autoFillMin) {
        setBaseSalary(String(res.data.base_salary_min));
      }
    } catch {
      if (reqId !== rangeReqIdRef.current) return;
      setSalaryRange(null);
    } finally {
      if (reqId === rangeReqIdRef.current) {
        setLoadingRange(false);
      }
    }
  };

  const openCreate = () => {
    rangeReqIdRef.current += 1;
    setLoadingRange(false);
    setEditingRow(null);
    setEmployeeId('');
    setContractType('PKWT');
    setDocNo('');
    setBaseSalary('');
    setStartDate('');
    setFinishDate('');
    setStatus('AKTIF');
    setSalaryRange(null);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (row: ContractRow) => {
    setEditingRow(row);
    setEmployeeId(row.employee_id);
    setContractType(row.contract_type);
    setDocNo(row.contract_document_no);
    setBaseSalary(String(row.base_salary));
    setStartDate(row.start_date ? row.start_date.slice(0, 10) : '');
    setFinishDate(row.finish_date ? row.finish_date.slice(0, 10) : '');
    setStatus(row.status);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
    void fetchSalaryRange(row.employee_id, false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setFieldErrors({});

    const numericSalary = Number(baseSalary);
    if (salaryRange) {
      const minSal = Number(salaryRange.base_salary_min);
      const maxSal = Number(salaryRange.base_salary_max);
      if (Number.isNaN(numericSalary) || numericSalary < minSal || numericSalary > maxSal) {
        const msg = `Rentang gaji ${salaryRange.position_name}: Rp${fmtNum(minSal)} – Rp${fmtNum(maxSal)}.`;
        setFieldErrors({ base_salary: msg });
        setFormError(msg);
        setSaving(false);
        return;
      }
    }

    try {
      if (editingRow) {
        const key = encodeURIComponent(`${editingRow.employee_id}~${editingRow.contract_seq}`);
        await smbdPatch(`/employment-contracts/${key}`, {
          contract_type: contractType,
          contract_document_no: docNo,
          base_salary: numericSalary,
          start_date: startDate,
          finish_date: finishDate || null,
          status,
        });
      } else {
        await smbdPost('/employment-contracts', {
          employee_id: employeeId,
          contract_type: contractType,
          contract_document_no: docNo,
          base_salary: numericSalary,
          start_date: startDate,
          finish_date: finishDate || null,
          status,
        });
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

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari karyawan / no. dokumen..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            containerClassName="min-w-[220px]"
          />
          <Select
            value={filterEmp}
            onChange={(e) => {
              setFilterEmp(e.target.value);
              setPage(1);
            }}
            placeholder="Semua Karyawan"
            options={employeeOptions}
            containerClassName="min-w-[180px]"
          />
          <Select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            placeholder="Semua Status"
            options={['AKTIF', 'SELESAI', 'DIPUTUS'].map((v) => ({ value: v, label: v }))}
            containerClassName="min-w-[150px]"
          />
        </div>
        <Button variant="primary" onClick={openCreate}>
          + Tambah
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Karyawan</th>
              <th className="border-b border-line px-3 py-2.5">Jenis</th>
              <th className="border-b border-line px-3 py-2.5">No. Dokumen</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Gaji Pokok</th>
              <th className="border-b border-line px-3 py-2.5">Mulai</th>
              <th className="border-b border-line px-3 py-2.5">Selesai</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-ink-muted">
                  Memuat data...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-ink-muted">
                  Belum ada data.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={`${r.employee_id}~${r.contract_seq}`} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2">
                    <div className="font-semibold text-ink">{r.employee_name}</div>
                    <div className="text-[11px] text-ink-muted">Kontrak ke-{r.contract_seq}</div>
                  </td>
                  <td className="px-3 py-2">{r.contract_type}</td>
                  <td className="px-3 py-2 font-mono">{r.contract_document_no}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.base_salary)}</td>
                  <td className="px-3 py-2">{r.start_date ? r.start_date.slice(0, 10) : '—'}</td>
                  <td className="px-3 py-2">{r.finish_date ? r.finish_date.slice(0, 10) : '—'}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'AKTIF' ? 'success' : 'neutral'}>{r.status}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
                      Ubah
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
          Total {meta.total} data — Halaman {meta.current_page} dari {meta.last_page}
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Sebelumnya
          </Button>
          <Button size="sm" variant="secondary" disabled={page >= meta.last_page || loading} onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}>
            Berikutnya
          </Button>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingRow ? 'Ubah Kontrak Kerja' : 'Tambah Kontrak Kerja'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button variant="primary" loading={saving} type="submit" form="contract-form">
              Simpan
            </Button>
          </>
        }
      >
        <form id="contract-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Select
              label="Karyawan"
              required
              disabled={Boolean(editingRow)}
              value={employeeId}
              onChange={(e) => {
                const nextId = e.target.value;
                setEmployeeId(nextId);
                void fetchSalaryRange(nextId, true);
              }}
              placeholder="-- Pilih Karyawan --"
              options={employeeOptions}
              error={fieldErrors.employee_id}
            />
            <Select
              label="Jenis Kontrak"
              required
              value={contractType}
              onChange={(e) => setContractType(e.target.value)}
              options={['PKWT', 'PKWTT', 'HARIAN', 'MAGANG'].map((v) => ({ value: v, label: v }))}
              error={fieldErrors.contract_type}
            />
            <Input
              label="No. Dokumen"
              required
              maxLength={30}
              value={docNo}
              onChange={(e) => setDocNo(e.target.value)}
              error={fieldErrors.contract_document_no}
            />
            <div>
              <Input
                label="Gaji Pokok"
                type="number"
                step="any"
                required
                min={salaryRange ? Number(salaryRange.base_salary_min) : 0}
                max={salaryRange ? Number(salaryRange.base_salary_max) : undefined}
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                error={fieldErrors.base_salary}
              />
              {loadingRange ? (
                <p className="mt-1 text-[11px] text-ink-muted">Memuat rentang gaji jabatan...</p>
              ) : salaryRange ? (
                <p className="mt-1 text-[11px] text-ink-muted">
                  Rentang jabatan <strong>{salaryRange.position_name}</strong>: Rp
                  {fmtNum(salaryRange.base_salary_min)} – Rp{fmtNum(salaryRange.base_salary_max)}
                </p>
              ) : null}
            </div>
            <Input
              label="Mulai"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              error={fieldErrors.start_date}
            />
            <Input
              label="Selesai"
              type="date"
              value={finishDate}
              onChange={(e) => setFinishDate(e.target.value)}
              error={fieldErrors.finish_date}
            />
            <Select
              label="Status"
              required
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={['AKTIF', 'SELESAI', 'DIPUTUS'].map((v) => ({ value: v, label: v }))}
              error={fieldErrors.status}
            />
          </div>
        </form>
      </Modal>
    </Card>
  );
}

const internsConfig: CrudConfig = {
  path: 'interns',
  title: 'Peserta Magang',
  pk: ['employee_id'],
  columns: [
    { name: 'employee_id', label: 'Peserta Magang', type: 'uuid', required: true, options: 'employees-intern', readOnlyOnEdit: true, displayField: 'employee_name' },
    { name: 'mentor_id', label: 'Pembimbing', type: 'uuid', required: true, options: 'employees', displayField: 'mentor_name' },
    { name: 'institution', label: 'Institusi', type: 'string', required: true, max: 100 },
    { name: 'major', label: 'Jurusan', type: 'string', required: true, max: 80 },
    { name: 'program_type', label: 'Program', type: 'string', required: true, enum: ['PKL', 'KAMPUS', 'MANDIRI'] },
    { name: 'allowance', label: 'Uang Saku', type: 'decimal', required: true, min: 0 },
    { name: 'start_date', label: 'Mulai', type: 'date', required: true },
    { name: 'finish_date', label: 'Selesai', type: 'date', required: true },
    { name: 'final_score', label: 'Nilai Akhir', type: 'decimal', min: 0, max: 100 },
  ],
  filters: ['program_type'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const attendancesConfig: CrudConfig = {
  path: 'attendances',
  title: 'Absensi',
  pk: ['employee_id', 'work_date'],
  columns: [
    { name: 'employee_id', label: 'Karyawan', type: 'uuid', required: true, options: 'employees', readOnlyOnEdit: true, displayField: 'employee_name' },
    { name: 'work_date', label: 'Tanggal', type: 'date', required: true, readOnlyOnEdit: true },
    { name: 'clock_in', label: 'Jam Masuk', type: 'time' },
    { name: 'clock_out', label: 'Jam Pulang', type: 'time' },
    { name: 'overtime_hours', label: 'Lembur (Jam)', type: 'decimal', computed: true },
    { name: 'attendance_status', label: 'Status', type: 'string', required: true, enum: ['HADIR', 'IZIN', 'SAKIT', 'ALPA', 'CUTI'] },
  ],
  filters: ['employee_id', 'attendance_status'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

interface PayrollRow {
  employee_id: string;
  employee_name: string;
  ptkp_status?: string;
  position_name: string;
  period_year: number;
  period_month: number;
  bank_name: string;
  base_salary: number;
  position_allowance: number;
  meal_allowance: number;
  transport_allowance: number;
  overtime_pay: number;
  bpjs_jht_deduction?: number;
  bpjs_jp_deduction?: number;
  bpjs_health_deduction?: number;
  bpjs_deduction: number;
  pph21_deduction: number;
  other_deduction: number;
  net_pay: number;
  status: string;
  paid_date: string | null;
}

const fmtNum = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n ?? 0));

function PenggajianTab() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [bankAccountId, setBankAccountId] = useState('');
  const [markPaid, setMarkPaid] = useState(false);
  const [paidDate, setPaidDate] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { options: bankOptions } = useOptions('bank-accounts');

  const loadPayrolls = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await smbdGet<PayrollRow[]>('/payrolls', { year, month });
      setRows(res.data ?? []);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    void loadPayrolls();
  }, [loadPayrolls]);

  const handleProcess = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost<{ rows_created: number }>('/payrolls/process', {
        period_year: year,
        period_month: month,
        bank_account_id: bankAccountId,
        mark_paid: markPaid,
        paid_date: markPaid ? paidDate : null,
      });
      setModalOpen(false);
      setSuccessMsg(
        res.message ?? `Penggajian diproses (${res.data.rows_created} baris dibuat).`,
      );
      await loadPayrolls();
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
            label="Tahun"
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            containerClassName="w-28"
          />
          <Select
            label="Bulan"
            value={String(month)}
            onChange={(e) => setMonth(Number(e.target.value))}
            options={Array.from({ length: 12 }, (_, i) => ({
              value: String(i + 1),
              label: `Bulan ${i + 1}`,
            }))}
            containerClassName="w-36"
          />
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setFormError(null);
            setModalOpen(true);
          }}
        >
          Proses Gaji (SP)
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Karyawan</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Gaji Pokok</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Tunjangan</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Lembur</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Potongan</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Gaji Bersih</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">
                  Memuat data penggajian...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">
                  Belum ada data gaji untuk periode {month}/{year}.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const allow =
                  Number(r.position_allowance) +
                  Number(r.meal_allowance) +
                  Number(r.transport_allowance);
                const deduct =
                  Number(r.bpjs_deduction) +
                  Number(r.pph21_deduction) +
                  Number(r.other_deduction);
                return (
                  <tr key={r.employee_id} className="border-b border-line hover:bg-strip/40">
                    <td className="px-3 py-2">
                      <div className="font-semibold text-ink">{r.employee_name}</div>
                      <div className="text-xs text-ink-muted">
                        {r.position_name}
                        {r.ptkp_status ? ` · PTKP ${r.ptkp_status}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(r.base_salary)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      <div>{fmtNum(allow)}</div>
                      <div className="text-[10px] text-ink-muted whitespace-nowrap">
                        Jab {fmtNum(r.position_allowance)} · Mkn {fmtNum(r.meal_allowance)} · Tr {fmtNum(r.transport_allowance)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{fmtNum(r.overtime_pay)}</td>
                    <td className="px-3 py-2 text-right font-mono text-danger">
                      <div>{fmtNum(deduct)}</div>
                      <div className="text-[10px] text-ink-muted whitespace-nowrap">
                        BPJS {fmtNum(r.bpjs_deduction)}
                        {(r.bpjs_jht_deduction || r.bpjs_jp_deduction || r.bpjs_health_deduction)
                          ? ` (JHT ${fmtNum(r.bpjs_jht_deduction ?? 0)}, JP ${fmtNum(r.bpjs_jp_deduction ?? 0)}, Kes ${fmtNum(r.bpjs_health_deduction ?? 0)})`
                          : ''}
                        {' '}· PPh21 {fmtNum(r.pph21_deduction)} · Alpa {fmtNum(r.other_deduction)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{fmtNum(r.net_pay)}</td>
                    <td className="px-3 py-2">
                      <Badge tone={r.status === 'DIBAYAR' ? 'success' : 'warning'}>
                        {r.status}
                      </Badge>
                      {r.paid_date && (
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {r.paid_date.slice(0, 10)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={`Proses Penggajian ${month}/${year}`}
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button variant="primary" loading={saving} type="submit" form="payroll-process-form">
              Jalankan SP
            </Button>
          </>
        }
      >
        <form id="payroll-process-form" onSubmit={handleProcess} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <p className="text-xs text-ink-muted">
            Menjalankan <code>garment.sp_process_payroll</code> berdasarkan master jabatan,
            pengaturan penggajian (<code>payroll_settings</code>), absensi (hari HADIR, ALPA,
            dan lembur dari trigger), serta tarif PPh21 (<code>pph21_rates</code> &amp; PTKP).
            Baris PPh21 periode ini otomatis dicatat ke tabel <code>taxes</code>. Jika ditandai
            <strong> DIBAYAR</strong>, jurnal pembayaran (debit <code>5-2100</code>, kredit
            Kas/Bank) otomatis diposting lewat <code>sp_post_journal</code>.
          </p>
          <Select
            label="Rekening Perusahaan"
            required
            value={bankAccountId}
            onChange={(e) => setBankAccountId(e.target.value)}
            placeholder="-- Pilih Rekening --"
            options={bankOptions}
          />
          <Checkbox
            label="Tandai langsung sebagai DIBAYAR"
            checked={markPaid}
            onChange={(e) => setMarkPaid(e.target.checked)}
          />
          {markPaid && (
            <Input
              label="Tanggal Pembayaran"
              type="date"
              required
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
            />
          )}
        </form>
      </Modal>
    </Card>
  );
}

export default function SdmPage() {
  return (
    <SmbdTabsPage
      title="SDM & Penggajian"
      description="Kelola data karyawan, kontrak kerja, magang, absensi, penggajian, serta master jabatan, shift, dan pengaturan gaji."
      tabs={[
        { id: 'employees', label: 'Karyawan', content: <SmbdCrudTab config={employeesConfig} /> },
        { id: 'contracts', label: 'Kontrak Kerja', content: <KontrakTab /> },
        { id: 'interns', label: 'Magang', content: <SmbdCrudTab config={internsConfig} /> },
        { id: 'attendances', label: 'Absensi', content: <SmbdCrudTab config={attendancesConfig} /> },
        { id: 'payrolls', label: 'Penggajian', content: <PenggajianTab /> },
        { id: 'positions', label: 'Jabatan', content: <SmbdCrudTab config={positionsConfig} /> },
        { id: 'shifts', label: 'Shift', content: <SmbdCrudTab config={shiftsConfig} /> },
        {
          id: 'payroll-settings',
          label: 'Pengaturan Gaji',
          content: (
            <SmbdCrudTab
              config={payrollSettingsConfig}
              note="Parameter kalkulasi gaji (PP 35/2021 & BPJS TK). Baris berstatus 'Data Asumsi' menggunakan angka contoh karena data resmi PT Solaris belum tersedia."
            />
          ),
        },
      ]}
    />
  );
}
