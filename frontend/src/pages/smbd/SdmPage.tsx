import { useCallback, useEffect, useState, type FormEvent } from 'react';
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
import { parseApiError } from '../../lib/http';
import { smbdGet, smbdPost, useOptions, type CrudConfig } from './smbdApi';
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

const contractsConfig: CrudConfig = {
  path: 'employment-contracts',
  title: 'Kontrak Kerja',
  pk: ['employee_id', 'contract_seq'],
  columns: [
    { name: 'employee_id', label: 'Karyawan', type: 'uuid', required: true, options: 'employees', readOnlyOnEdit: true, displayField: 'employee_name' },
    { name: 'contract_type', label: 'Jenis Kontrak', type: 'string', required: true, enum: ['PKWT', 'PKWTT', 'HARIAN', 'MAGANG'] },
    { name: 'contract_document_no', label: 'No. Dokumen', type: 'string', required: true, max: 30 },
    { name: 'base_salary', label: 'Gaji Pokok', type: 'decimal', required: true, min: 0 },
    { name: 'start_date', label: 'Mulai', type: 'date', required: true },
    { name: 'finish_date', label: 'Selesai', type: 'date' },
    { name: 'status', label: 'Status', type: 'string', required: true, enum: ['AKTIF', 'SELESAI', 'DIPUTUS'] },
  ],
  filters: ['employee_id', 'status'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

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
            Baris PPh21 periode ini otomatis dicatat ke tabel <code>taxes</code>.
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
      description="Kelola data karyawan, kontrak kerja, peserta magang, absensi, dan proses penggajian."
      tabs={[
        { id: 'employees', label: 'Karyawan', content: <SmbdCrudTab config={employeesConfig} /> },
        { id: 'contracts', label: 'Kontrak Kerja', content: <SmbdCrudTab config={contractsConfig} /> },
        { id: 'interns', label: 'Magang', content: <SmbdCrudTab config={internsConfig} /> },
        { id: 'attendances', label: 'Absensi', content: <SmbdCrudTab config={attendancesConfig} /> },
        { id: 'payrolls', label: 'Penggajian', content: <PenggajianTab /> },
      ]}
    />
  );
}
