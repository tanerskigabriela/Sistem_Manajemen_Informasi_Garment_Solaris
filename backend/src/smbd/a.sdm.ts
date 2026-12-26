import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import type { FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { getSmbdActor } from './context';
import { createCrudRouter } from './crud';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const router = Router();

const fmtRp = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n ?? 0));

async function validateSalaryRangeForEmployee(
  tx: sql.Transaction,
  employeeId: string,
  baseSalary: number,
): Promise<void> {
  const posRes = await new sql.Request(tx)
    .input('employee_id', sql.UniqueIdentifier, employeeId)
    .query<{
      position_name: string;
      base_salary_min: number;
      base_salary_max: number;
    }>(`
      SELECT p.position_name, p.base_salary_min, p.base_salary_max
      FROM garment.employees e
      JOIN garment.positions p ON p.id = e.position_id
      WHERE e.id = @employee_id;
    `);
  const pos = posRes.recordset[0];
  if (!pos) {
    throw smbdError(SMBD_ERROR.NOT_FOUND, 'Karyawan atau jabatan tidak ditemukan.');
  }
  const minSal = Number(pos.base_salary_min);
  const maxSal = Number(pos.base_salary_max);
  if (baseSalary < minSal || baseSalary > maxSal) {
    throw smbdError(
      SMBD_ERROR.VALIDATION,
      `Gaji pokok harus dalam rentang jabatan ${pos.position_name} (Rp${fmtRp(minSal)} – Rp${fmtRp(maxSal)}).`,
      [
        {
          field: 'base_salary',
          message: `Rentang gaji ${pos.position_name}: Rp${fmtRp(minSal)} – Rp${fmtRp(maxSal)}.`,
        },
      ],
    );
  }
}

// A8: Info rentang gaji berdasarkan jabatan karyawan (dipakai form Kontrak Kerja)
router.get(
  '/employees/:id/salary-range',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '').trim();
      if (!z.string().uuid().safeParse(id).success) {
        throw smbdError(SMBD_ERROR.VALIDATION, 'ID karyawan tidak valid.');
      }
      const pool = await getPool('smbd');
      const result = await pool
        .request()
        .input('id', sql.UniqueIdentifier, id)
        .query<{
          position_id: string;
          position_name: string;
          base_salary_min: number;
          base_salary_max: number;
          position_allowance: number;
        }>(`
          SELECT p.id AS position_id,
                 p.position_name,
                 p.base_salary_min,
                 p.base_salary_max,
                 p.position_allowance
          FROM garment.employees e
          JOIN garment.positions p ON p.id = e.position_id
          WHERE e.id = @id;
        `);
      const row = result.recordset[0];
      if (!row) {
        throw smbdError(SMBD_ERROR.NOT_FOUND, 'Karyawan tidak ditemukan.');
      }
      sendSuccess(res, row);
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

// 1. Karyawan (employees)
router.use(
  createCrudRouter({
    path: 'employees',
    table: 'garment.employees',
    resourceType: 'garment.employees',
    pk: ['id'],
    columns: [
      { name: 'nik', label: 'NIK', type: 'string', required: true, max: 16 },
      { name: 'full_name', label: 'Nama Lengkap', type: 'string', required: true, max: 100 },
      { name: 'birth_date', label: 'Tanggal Lahir', type: 'date', required: true, hideInList: true },
      { name: 'gender', label: 'Jenis Kelamin', type: 'string', required: true, enum: ['L', 'P'] },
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
      { name: 'division_id', label: 'Divisi', type: 'uuid', required: true, options: 'divisions' },
      { name: 'position_id', label: 'Jabatan', type: 'uuid', required: true, options: 'positions' },
      { name: 'shift_id', label: 'Shift', type: 'uuid', options: 'shifts' },
      { name: 'join_date', label: 'Tanggal Masuk', type: 'date', required: true },
      { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
    ],
    listSql: `
      SELECT e.*, d.division_name, p.position_name, sh.shift_name
      FROM garment.employees e
      JOIN garment.divisions d ON d.id = e.division_id
      JOIN garment.positions p ON p.id = e.position_id
      LEFT JOIN garment.shifts sh ON sh.id = e.shift_id
    `,
    searchColumns: ['nik', 'full_name', 'phone', 'division_name', 'position_name'],
    filters: ['employee_type', 'division_id'],
    orderBy: 'is_active DESC, full_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
    softDelete: 'is_active',
  }),
);

// 2. Kontrak Kerja (employment_contracts) — POST khusus agar contract_seq = MAX + 1 per karyawan
const createContractSchema = z.object({
  employee_id: z.string().uuid('Karyawan wajib dipilih.'),
  contract_type: z.enum(['PKWT', 'PKWTT', 'HARIAN', 'MAGANG']),
  contract_document_no: z.string().trim().min(1, 'Nomor dokumen wajib diisi.').max(30),
  base_salary: z.coerce.number().positive('Gaji pokok harus lebih dari 0.'),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal mulai berformat YYYY-MM-DD.'),
  finish_date: z
    .preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  status: z.enum(['AKTIF', 'SELESAI', 'DIPUTUS']),
});

router.post(
  '/employment-contracts',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createContractSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const d = parsed.data;
      if (d.finish_date && d.finish_date < d.start_date) {
        throw smbdError(
          SMBD_ERROR.VALIDATION,
          'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
          [{ field: 'finish_date', message: 'Tanggal selesai harus >= tanggal mulai.' }],
        );
      }
      const { device, ip_address } = getRequestMeta(req);
      const inserted = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);
        await validateSalaryRangeForEmployee(tx, d.employee_id, d.base_salary);

        const seqRes = await new sql.Request(tx)
          .input('employee_id', sql.UniqueIdentifier, d.employee_id)
          .query<{ next_seq: number }>(`
            SELECT ISNULL(MAX(contract_seq), 0) + 1 AS next_seq
            FROM garment.employment_contracts WITH (UPDLOCK, HOLDLOCK)
            WHERE employee_id = @employee_id;
          `);
        const nextSeq = seqRes.recordset[0]?.next_seq ?? 1;

        const insRes = await new sql.Request(tx)
          .input('employee_id', sql.UniqueIdentifier, d.employee_id)
          .input('contract_seq', sql.TinyInt, nextSeq)
          .input('contract_type', sql.VarChar(10), d.contract_type)
          .input('contract_document_no', sql.VarChar(30), d.contract_document_no)
          .input('base_salary', sql.Decimal(16, 2), d.base_salary)
          .input('start_date', sql.Date, d.start_date)
          .input('finish_date', sql.Date, d.finish_date ?? null)
          .input('status', sql.VarChar(10), d.status)
          .query(`
            INSERT INTO garment.employment_contracts
              (employee_id, contract_seq, contract_type, contract_document_no, base_salary, start_date, finish_date, status)
            VALUES
              (@employee_id, @contract_seq, @contract_type, @contract_document_no, @base_salary, @start_date, @finish_date, @status);
            SELECT *
            FROM garment.employment_contracts
            WHERE employee_id = @employee_id AND contract_seq = @contract_seq;
          `);

        const row = insRes.recordset[0] as Record<string, unknown>;
        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.TAMBAH,
          resource_type: 'garment.employment_contracts',
          resource_id: d.employee_id,
          new_values: {
            _key: { employee_id: d.employee_id, contract_seq: nextSeq },
            ...row,
          },
          device,
          ip_address,
        });
        return row;
      }, 'smbd');

      sendSuccess(res, inserted, 'Kontrak kerja berhasil ditambahkan.', undefined, 201);
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

// A8: PATCH khusus agar perubahan gaji pokok tetap tervalidasi terhadap rentang jabatan
const updateContractSchema = z.object({
  contract_type: z.enum(['PKWT', 'PKWTT', 'HARIAN', 'MAGANG']).optional(),
  contract_document_no: z.string().trim().min(1, 'Nomor dokumen wajib diisi.').max(30).optional(),
  base_salary: z.coerce.number().positive('Gaji pokok harus lebih dari 0.').optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal mulai berformat YYYY-MM-DD.').optional(),
  finish_date: z
    .preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  status: z.enum(['AKTIF', 'SELESAI', 'DIPUTUS']).optional(),
});

router.patch(
  '/employment-contracts/:key',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parts = decodeURIComponent(String(req.params.key ?? '')).split('~');
      if (parts.length !== 2 || !z.string().uuid().safeParse(parts[0]).success) {
        throw smbdError(SMBD_ERROR.NOT_FOUND);
      }
      const employeeId = parts[0];
      const contractSeq = Number(parts[1]);
      if (!Number.isInteger(contractSeq) || contractSeq < 1 || contractSeq > 255) {
        throw smbdError(SMBD_ERROR.NOT_FOUND);
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      if ('employee_id' in body || 'contract_seq' in body) {
        throw smbdError(SMBD_ERROR.VALIDATION, 'Kolom Karyawan dan Urutan tidak dapat diubah.');
      }

      const parsed = updateContractSchema.safeParse(body);
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const d = parsed.data;
      const entries = Object.entries(d).filter(([, v]) => v !== undefined);
      if (entries.length === 0) {
        throw smbdError(SMBD_ERROR.VALIDATION, 'Tidak ada kolom yang diubah.');
      }

      const { device, ip_address } = getRequestMeta(req);
      const updated = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);
        const existingRes = await new sql.Request(tx)
          .input('employee_id', sql.UniqueIdentifier, employeeId)
          .input('contract_seq', sql.TinyInt, contractSeq)
          .query<Record<string, unknown>>(`
            SELECT * FROM garment.employment_contracts
            WHERE employee_id = @employee_id AND contract_seq = @contract_seq;
          `);
        const existing = existingRes.recordset[0];
        if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND);

        const nextStart =
          d.start_date ??
          (existing.start_date instanceof Date
            ? existing.start_date.toISOString().slice(0, 10)
            : String(existing.start_date ?? '').slice(0, 10));
        const nextFinish =
          d.finish_date !== undefined
            ? d.finish_date
            : existing.finish_date
              ? existing.finish_date instanceof Date
                ? existing.finish_date.toISOString().slice(0, 10)
                : String(existing.finish_date).slice(0, 10)
              : null;
        if (nextFinish && nextFinish < nextStart) {
          throw smbdError(
            SMBD_ERROR.VALIDATION,
            'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
            [{ field: 'finish_date', message: 'Tanggal selesai harus >= tanggal mulai.' }],
          );
        }

        if (d.base_salary !== undefined) {
          await validateSalaryRangeForEmployee(tx, employeeId, d.base_salary);
        }

        const updReq = new sql.Request(tx)
          .input('employee_id', sql.UniqueIdentifier, employeeId)
          .input('contract_seq', sql.TinyInt, contractSeq);
        const sets: string[] = [];
        if (d.contract_type !== undefined) {
          updReq.input('contract_type', sql.VarChar(10), d.contract_type);
          sets.push('[contract_type] = @contract_type');
        }
        if (d.contract_document_no !== undefined) {
          updReq.input('contract_document_no', sql.VarChar(30), d.contract_document_no);
          sets.push('[contract_document_no] = @contract_document_no');
        }
        if (d.base_salary !== undefined) {
          updReq.input('base_salary', sql.Decimal(16, 2), d.base_salary);
          sets.push('[base_salary] = @base_salary');
        }
        if (d.start_date !== undefined) {
          updReq.input('start_date', sql.Date, d.start_date);
          sets.push('[start_date] = @start_date');
        }
        if (d.finish_date !== undefined) {
          updReq.input('finish_date', sql.Date, d.finish_date ?? null);
          sets.push('[finish_date] = @finish_date');
        }
        if (d.status !== undefined) {
          updReq.input('status', sql.VarChar(10), d.status);
          sets.push('[status] = @status');
        }

        const updRes = await updReq.query<Record<string, unknown>>(`
          UPDATE garment.employment_contracts
          SET ${sets.join(', ')}
          WHERE employee_id = @employee_id AND contract_seq = @contract_seq;
          SELECT * FROM garment.employment_contracts
          WHERE employee_id = @employee_id AND contract_seq = @contract_seq;
        `);
        const row = updRes.recordset[0] as Record<string, unknown>;

        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.UBAH,
          resource_type: 'garment.employment_contracts',
          resource_id: employeeId,
          old_values: { _key: { employee_id: employeeId, contract_seq: contractSeq }, ...existing },
          new_values: { _key: { employee_id: employeeId, contract_seq: contractSeq }, ...row },
          device,
          ip_address,
        });
        return row;
      }, 'smbd');

      sendSuccess(res, updated, 'Kontrak kerja berhasil diperbarui.');
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

router.use(
  createCrudRouter({
    path: 'employment-contracts',
    table: 'garment.employment_contracts',
    resourceType: 'garment.employment_contracts',
    pk: ['employee_id', 'contract_seq'],
    columns: [
      { name: 'employee_id', label: 'Karyawan', type: 'uuid', required: true, options: 'employees', readOnlyOnEdit: true },
      { name: 'contract_seq', label: 'Urutan', type: 'int', readOnlyOnEdit: true },
      { name: 'contract_type', label: 'Jenis Kontrak', type: 'string', required: true, enum: ['PKWT', 'PKWTT', 'HARIAN', 'MAGANG'] },
      { name: 'contract_document_no', label: 'No. Dokumen', type: 'string', required: true, max: 30 },
      { name: 'base_salary', label: 'Gaji Pokok', type: 'decimal', required: true, min: 0 },
      { name: 'start_date', label: 'Tanggal Mulai', type: 'date', required: true },
      { name: 'finish_date', label: 'Tanggal Selesai', type: 'date' },
      { name: 'status', label: 'Status', type: 'string', required: true, enum: ['AKTIF', 'SELESAI', 'DIPUTUS'] },
    ],
    listSql: `
      SELECT ec.*, e.full_name AS employee_name
      FROM garment.employment_contracts ec
      JOIN garment.employees e ON e.id = ec.employee_id
    `,
    searchColumns: ['employee_name', 'contract_document_no'],
    filters: ['employee_id', 'status'],
    orderBy: 'employee_name ASC, contract_seq DESC',
    allowCreate: false,
    allowUpdate: false,
    allowDelete: false,
  }),
);

// 3. Magang (interns)
router.use(
  createCrudRouter({
    path: 'interns',
    table: 'garment.interns',
    resourceType: 'garment.interns',
    pk: ['employee_id'],
    columns: [
      { name: 'employee_id', label: 'Peserta Magang', type: 'uuid', required: true, options: 'employees-intern', readOnlyOnEdit: true },
      { name: 'mentor_id', label: 'Pembimbing', type: 'uuid', required: true, options: 'employees' },
      { name: 'institution', label: 'Institusi', type: 'string', required: true, max: 100 },
      { name: 'major', label: 'Jurusan', type: 'string', required: true, max: 80 },
      { name: 'program_type', label: 'Program', type: 'string', required: true, enum: ['PKL', 'KAMPUS', 'MANDIRI'] },
      { name: 'allowance', label: 'Uang Saku', type: 'decimal', required: true, min: 0 },
      { name: 'start_date', label: 'Mulai', type: 'date', required: true },
      { name: 'finish_date', label: 'Selesai', type: 'date', required: true },
      { name: 'final_score', label: 'Nilai Akhir', type: 'decimal', min: 0, max: 100 },
    ],
    listSql: `
      SELECT i.*, e.full_name AS employee_name, m.full_name AS mentor_name
      FROM garment.interns i
      JOIN garment.employees e ON e.id = i.employee_id
      JOIN garment.employees m ON m.id = i.mentor_id
    `,
    searchColumns: ['employee_name', 'mentor_name', 'institution', 'major'],
    filters: ['program_type'],
    orderBy: 'start_date DESC, employee_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 4. Absensi (attendances)
router.use(
  createCrudRouter({
    path: 'attendances',
    table: 'garment.attendances',
    resourceType: 'garment.attendances',
    pk: ['employee_id', 'work_date'],
    columns: [
      { name: 'employee_id', label: 'Karyawan', type: 'uuid', required: true, options: 'employees', readOnlyOnEdit: true },
      { name: 'work_date', label: 'Tanggal Kerja', type: 'date', required: true, readOnlyOnEdit: true },
      { name: 'clock_in', label: 'Jam Masuk', type: 'time' },
      { name: 'clock_out', label: 'Jam Pulang', type: 'time' },
      { name: 'overtime_hours', label: 'Lembur (Jam)', type: 'decimal', computed: true },
      { name: 'attendance_status', label: 'Status', type: 'string', required: true, enum: ['HADIR', 'IZIN', 'SAKIT', 'ALPA', 'CUTI'] },
    ],
    listSql: `
      SELECT a.*, e.full_name AS employee_name
      FROM garment.attendances a
      JOIN garment.employees e ON e.id = a.employee_id
    `,
    searchColumns: ['employee_name'],
    filters: ['employee_id', 'attendance_status'],
    orderBy: 'work_date DESC, employee_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 5. Penggajian (payrolls + sp_process_payroll)
const processPayrollSchema = z.object({
  period_year: z.coerce.number().int().min(2000).max(2100),
  period_month: z.coerce.number().int().min(1).max(12),
  bank_account_id: z.string().uuid('Rekening perusahaan wajib dipilih.'),
  mark_paid: z.boolean().optional().default(false),
  paid_date: z
    .preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
});

router.post(
  '/payrolls/process',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = processPayrollSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const d = parsed.data;
      const { device, ip_address } = getRequestMeta(req);

      const result = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);
        const spRes = await new sql.Request(tx)
          .input('period_year', sql.SmallInt, d.period_year)
          .input('period_month', sql.TinyInt, d.period_month)
          .input('factory_id', sql.UniqueIdentifier, actor.factory_id)
          .input('bank_account_id', sql.UniqueIdentifier, d.bank_account_id)
          .input('mark_paid', sql.Bit, d.mark_paid)
          .input('paid_date', sql.Date, d.paid_date ?? null)
          .input('created_by', sql.UniqueIdentifier, actor.employee_id)
          .output('rows_created', sql.Int)
          .execute('garment.sp_process_payroll');

        const rowsCreated = Number(spRes.output.rows_created ?? 0);
        const periodKey = `${d.period_year}-${String(d.period_month).padStart(2, '0')}`;

        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.TAMBAH,
          resource_type: 'garment.payrolls',
          resource_id: periodKey,
          new_values: {
            period_year: d.period_year,
            period_month: d.period_month,
            mark_paid: d.mark_paid,
            rows_created: rowsCreated,
          },
          device,
          ip_address,
        });

        return { rows_created: rowsCreated };
      }, 'smbd');

      sendSuccess(
        res,
        result,
        `Proses penggajian selesai (${result.rows_created} baris baru dibuat).`,
        undefined,
        201,
      );
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

router.get('/payrolls', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const year = Number(req.query.year ?? now.getFullYear()) || now.getFullYear();
    const month = Number(req.query.month ?? now.getMonth() + 1) || now.getMonth() + 1;

    const pool = await getPool('smbd');
    const result = await pool
      .request()
      .input('year', sql.SmallInt, year)
      .input('month', sql.TinyInt, month)
      .query(`
        SELECT
          p.employee_id,
          e.full_name AS employee_name,
          e.ptkp_status,
          pos.position_name,
          p.period_year,
          p.period_month,
          b.bank_name,
          b.account_no AS bank_account_no,
          p.base_salary,
          p.position_allowance,
          p.meal_allowance,
          p.transport_allowance,
          p.overtime_pay,
          p.bpjs_jht_deduction,
          p.bpjs_jp_deduction,
          p.bpjs_health_deduction,
          p.bpjs_deduction,
          p.pph21_deduction,
          p.other_deduction,
          (p.base_salary + p.position_allowance + p.meal_allowance + p.transport_allowance + p.overtime_pay)
            - (p.bpjs_deduction + p.pph21_deduction + p.other_deduction) AS net_pay,
          p.status,
          p.paid_date
        FROM garment.payrolls p
        JOIN garment.employees e ON e.id = p.employee_id
        JOIN garment.positions pos ON pos.id = e.position_id
        JOIN garment.company_bank_accounts b ON b.id = p.bank_account_id
        WHERE p.period_year = @year AND p.period_month = @month
        ORDER BY e.full_name ASC;
      `);

    sendSuccess(res, result.recordset);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

// 6. A10: Master Jabatan (positions)
router.use(
  createCrudRouter({
    path: 'positions',
    table: 'garment.positions',
    resourceType: 'garment.positions',
    pk: ['id'],
    columns: [
      { name: 'position_name', label: 'Nama Jabatan', type: 'string', required: true, max: 60 },
      { name: 'position_level', label: 'Level', type: 'int', required: true, min: 1, max: 10 },
      { name: 'base_salary_min', label: 'Gaji Min', type: 'decimal', required: true, min: 0 },
      { name: 'base_salary_max', label: 'Gaji Maks', type: 'decimal', required: true, min: 0 },
      { name: 'position_allowance', label: 'Tunjangan Jabatan', type: 'decimal', required: true, min: 0 },
    ],
    searchColumns: ['position_name'],
    orderBy: 'position_level ASC, position_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 7. A10: Master Shift (shifts)
router.use(
  createCrudRouter({
    path: 'shifts',
    table: 'garment.shifts',
    resourceType: 'garment.shifts',
    pk: ['id'],
    columns: [
      { name: 'shift_name', label: 'Nama Shift', type: 'string', required: true, max: 30 },
      { name: 'start_time', label: 'Jam Mulai', type: 'time', required: true },
      { name: 'end_time', label: 'Jam Selesai', type: 'time', required: true },
    ],
    searchColumns: ['shift_name'],
    orderBy: 'start_time ASC, shift_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 8. A10: Master Pengaturan Penggajian (payroll_settings)
router.use(
  createCrudRouter({
    path: 'payroll-settings',
    table: 'garment.payroll_settings',
    resourceType: 'garment.payroll_settings',
    pk: ['id'],
    columns: [
      { name: 'valid_from', label: 'Berlaku Sejak', type: 'date', required: true },
      { name: 'hourly_divisor', label: 'Pembagi Upah Sejam', type: 'decimal', required: true, min: 1 },
      { name: 'ot_first_hour_mult', label: 'Pengali Lembur Jam 1', type: 'decimal', required: true, min: 0 },
      { name: 'ot_next_hour_mult', label: 'Pengali Lembur Berikut', type: 'decimal', required: true, min: 0 },
      { name: 'ot_max_hours_per_day', label: 'Maks Lembur (Jam/Hari)', type: 'decimal', required: true, min: 0 },
      { name: 'meal_allowance_per_day', label: 'Uang Makan / Hari', type: 'decimal', required: true, min: 0 },
      { name: 'transport_allowance_per_day', label: 'Transport / Hari', type: 'decimal', required: true, min: 0 },
      { name: 'bpjs_jht_pct', label: 'JHT (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'bpjs_jp_pct', label: 'JP (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'bpjs_jp_wage_cap', label: 'Batas Upah JP', type: 'decimal', required: true, min: 0 },
      { name: 'bpjs_health_pct', label: 'BPJS Kes (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'bpjs_health_wage_cap', label: 'Batas Upah Kes', type: 'decimal', required: true, min: 0 },
      { name: 'working_days_per_month', label: 'Hari Kerja / Bulan', type: 'int', required: true, min: 1, max: 31 },
      { name: 'is_assumption', label: 'Data Asumsi', type: 'bit' },
      { name: 'notes', label: 'Catatan', type: 'string', max: 250, hideInList: true },
    ],
    searchColumns: ['notes'],
    orderBy: 'valid_from DESC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

export default router;
