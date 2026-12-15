import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE } from '../constants';
import { getPool } from '../db/pool';
import { logActivity } from '../utils/activity-log';
import { AppError, type FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess, type PaginationMeta } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { C_ERRORS } from './c.errors';
import { getSmbdActor } from './context';
import { createCrudRouter } from './crud';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = Router();

// 1. Peralatan (equipment)
router.use(
  createCrudRouter({
    path: 'equipment',
    table: 'garment.equipment',
    resourceType: 'garment.equipment',
    pk: ['id'],
    columns: [
      { name: 'equipment_name', label: 'Nama Peralatan', type: 'string', required: true, max: 60 },
      { name: 'equipment_type', label: 'Jenis', type: 'string', required: true, max: 60 },
      { name: 'brand', label: 'Merek', type: 'string', required: true, max: 60 },
      { name: 'serial_no', label: 'No. Seri', type: 'string', required: true, max: 40 },
      { name: 'line_id', label: 'Lini Produksi', type: 'uuid', options: 'production-lines' },
      { name: 'supplier_id', label: 'Supplier', type: 'uuid', options: 'suppliers', hideInList: true },
      { name: 'purchase_date', label: 'Tgl Beli', type: 'date', required: true },
      { name: 'purchase_price', label: 'Harga Beli', type: 'decimal', required: true, min: 0 },
      { name: 'service_interval_days', label: 'Interval Servis (Hari)', type: 'int', required: true, min: 1 },
      { name: 'status', label: 'Status', type: 'string', required: true, enum: ['AKTIF', 'PERBAIKAN', 'RUSAK'] },
      { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
    ],
    listSql: `
      SELECT eq.*, pl.line_name, s.supplier_name
      FROM garment.equipment eq
      LEFT JOIN garment.production_lines pl ON pl.id = eq.line_id
      LEFT JOIN garment.suppliers s ON s.id = eq.supplier_id
    `,
    searchColumns: ['equipment_name', 'equipment_type', 'brand', 'serial_no'],
    filters: ['status', 'line_id'],
    orderBy: 'equipment_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 2. Fasilitas (facilities — tidak boleh hapus)
router.use(
  createCrudRouter({
    path: 'facilities',
    table: 'garment.facilities',
    resourceType: 'garment.facilities',
    pk: ['id'],
    columns: [
      { name: 'facility_name', label: 'Nama Fasilitas', type: 'string', required: true, max: 60 },
      { name: 'facility_type', label: 'Jenis Fasilitas', type: 'string', required: true, max: 30 },
      { name: 'status', label: 'Status', type: 'string', required: true, enum: ['BAIK', 'RUSAK', 'PERBAIKAN'] },
      { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
    ],
    searchColumns: ['facility_name', 'facility_type'],
    filters: ['status'],
    orderBy: 'facility_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 3. Maintenance (diblokir hapus oleh trg_no_delete_maintenances, tanpa DELETE endpoint)
router.get('/maintenances', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(req.query.per_page ?? 20) || 20));
    const offset = (page - 1) * perPage;
    const status = typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : null;

    const pool = await getPool('smbd');
    const countReq = pool.request();
    const dataReq = pool.request();
    const whereSql = status ? 'WHERE m.status = @status' : '';
    if (status) {
      countReq.input('status', sql.VarChar(10), status);
      dataReq.input('status', sql.VarChar(10), status);
    }

    const countRes = await countReq.query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM garment.maintenances m ${whereSql};`,
    );
    const total = countRes.recordset[0]?.total ?? 0;

    dataReq.input('offset', sql.Int, offset);
    dataReq.input('per_page', sql.Int, perPage);
    const dataRes = await dataReq.query(`
      SELECT
        m.id,
        m.equipment_id,
        m.facility_id,
        CASE
          WHEN m.equipment_id IS NOT NULL THEN CONCAT(N'[Mesin] ', eq.equipment_name, N' (', eq.serial_no, N')')
          ELSE CONCAT(N'[Fasilitas] ', f.facility_name)
        END AS asset_label,
        m.maintenance_type,
        m.damage_description,
        m.corrective_action,
        m.repair_cost,
        m.status,
        m.reported_date,
        m.finish_date,
        rep.full_name AS reported_by_name,
        tech.full_name AS technician_name,
        v.supplier_name AS vendor_name,
        CASE
          WHEN m.equipment_id IS NOT NULL THEN
            DATEADD(
              DAY,
              eq.service_interval_days,
              CAST(ISNULL(
                (SELECT MAX(m2.finish_date) FROM garment.maintenances m2 WHERE m2.equipment_id = eq.id AND m2.status = 'SELESAI'),
                eq.purchase_date
              ) AS DATE)
            )
          ELSE NULL
        END AS next_service_due
      FROM garment.maintenances m
      JOIN garment.employees rep ON rep.id = m.reported_by
      LEFT JOIN garment.equipment eq ON eq.id = m.equipment_id
      LEFT JOIN garment.facilities f ON f.id = m.facility_id
      LEFT JOIN garment.employees tech ON tech.id = m.technician_id
      LEFT JOIN garment.suppliers v ON v.id = m.vendor_id
      ${whereSql}
      ORDER BY m.reported_date DESC, m.id DESC
      OFFSET @offset ROWS FETCH NEXT @per_page ROWS ONLY;
    `);

    // tanggal lokal (WIB), bukan UTC
    const nowD = new Date();
    const todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
    const rows = dataRes.recordset.map((r: Record<string, unknown>) => {
      const dueStr = r.next_service_due ? new Date(String(r.next_service_due)).toISOString().slice(0, 10) : null;
      return {
        ...r,
        next_service_due: dueStr,
        is_overdue: Boolean(dueStr && dueStr < todayStr),
      };
    });

    const meta: PaginationMeta = {
      current_page: page,
      per_page: perPage,
      total,
      last_page: Math.max(1, Math.ceil(total / perPage)),
    };
    sendSuccess(res, rows, undefined, meta);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const createMaintenanceSchema = z.object({
  equipment_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  facility_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  maintenance_type: z.enum(['PREVENTIF', 'KOREKTIF']),
  damage_description: z.string().trim().min(1, 'Deskripsi kerusakan/pekerjaan wajib diisi.').max(300),
  technician_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
  vendor_id: z.preprocess((v) => (v === '' ? null : v), z.string().uuid().nullable().optional()),
});

router.post('/maintenances', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createMaintenanceSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    if ((d.equipment_id && d.facility_id) || (!d.equipment_id && !d.facility_id)) {
      throw smbdError(SMBD_ERROR.VALIDATION, 'Pilih tepat satu: Peralatan atau Fasilitas.');
    }

    const { device, ip_address } = getRequestMeta(req);
    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const insRes = await new sql.Request(tx)
        .input('equipment_id', sql.UniqueIdentifier, d.equipment_id ?? null)
        .input('facility_id', sql.UniqueIdentifier, d.facility_id ?? null)
        .input('reported_by', sql.UniqueIdentifier, actor.employee_id)
        .input('technician_id', sql.UniqueIdentifier, d.technician_id ?? null)
        .input('vendor_id', sql.UniqueIdentifier, d.vendor_id ?? null)
        .input('maintenance_type', sql.VarChar(9), d.maintenance_type)
        .input('damage_description', sql.NVarChar(300), d.damage_description)
        .query(`
          -- OUTPUT wajib INTO karena tabel punya trigger (error 334)
          DECLARE @new TABLE (id UNIQUEIDENTIFIER);
          INSERT INTO garment.maintenances
            (equipment_id, facility_id, reported_by, technician_id, vendor_id, maintenance_type, damage_description, status)
          OUTPUT INSERTED.id INTO @new (id)
          VALUES
            (@equipment_id, @facility_id, @reported_by, @technician_id, @vendor_id, @maintenance_type, @damage_description, 'DILAPORKAN');
          SELECT m.* FROM garment.maintenances m JOIN @new n ON n.id = m.id;
        `);

      const row = insRes.recordset[0] as Record<string, unknown>;
      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.maintenances',
        resource_id: String(row.id ?? ''),
        new_values: {
          equipment_id: d.equipment_id ?? null,
          facility_id: d.facility_id ?? null,
          maintenance_type: d.maintenance_type,
          status: 'DILAPORKAN',
        },
        device,
        ip_address,
      });

      return row;
    }, 'smbd');

    sendSuccess(res, created, 'Laporan maintenance berhasil dicatat.', undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

const updateStatusSchema = z.object({
  status: z.enum(['DILAPORKAN', 'DIKERJAKAN', 'SELESAI']),
  corrective_action: z.preprocess((v) => (v === '' ? null : v), z.string().max(300).nullable().optional()),
  repair_cost: z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().min(0).nullable().optional()),
  finish_date: z.preprocess(
    (v) => (v === '' ? null : v),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal selesai harus berformat YYYY-MM-DD.')
      .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Tanggal selesai tidak valid.')
      .nullable()
      .optional(),
  ),
});

const ALLOWED_NEXT: Record<string, string> = {
  DILAPORKAN: 'DIKERJAKAN',
  DIKERJAKAN: 'SELESAI',
};

router.patch('/maintenances/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    if (!UUID_RE.test(id)) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Data maintenance tidak ditemukan.');
    const parsed = updateStatusSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const errors: FieldError[] = parsed.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
    }

    const d = parsed.data;
    if (d.status === 'SELESAI') {
      const errs: FieldError[] = [];
      if (!d.corrective_action?.trim()) {
        errs.push({ field: 'corrective_action', message: 'Tindakan perbaikan wajib diisi saat Selesai.' });
      }
      if (!d.finish_date?.trim()) {
        errs.push({ field: 'finish_date', message: 'Tanggal selesai wajib diisi.' });
      }
      if (errs.length > 0) {
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errs);
      }
    }

    const { device, ip_address } = getRequestMeta(req);
    const updated = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);
      const findRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query<{ id: string; status: string; reported_date: Date }>(
          `SELECT id, status, reported_date FROM garment.maintenances WITH (UPDLOCK, ROWLOCK) WHERE id = @id;`,
        );
      const existing = findRes.recordset[0];
      if (!existing) throw smbdError(SMBD_ERROR.NOT_FOUND, 'Data maintenance tidak ditemukan.');

      if (ALLOWED_NEXT[existing.status] !== d.status) {
        const def = C_ERRORS['ERR-AST-01'];
        throw new AppError(def.status, 'ERR-AST-01', def.message);
      }

      // finish_date (YYYY-MM-DD) disimpan sebagai pukul 23:59:59 hari itu, dihitung di SQL
      // supaya tidak bergeser zona waktu. Tidak boleh sebelum tanggal laporan.
      const finishDateVal = d.finish_date ?? null;
      if (finishDateVal) {
        const reportedDay = new Date(existing.reported_date).toISOString().slice(0, 10);
        if (finishDateVal < reportedDay) {
          throw smbdError(SMBD_ERROR.VALIDATION, undefined, [
            { field: 'finish_date', message: 'Tanggal selesai tidak boleh sebelum tanggal laporan.' },
          ]);
        }
      }

      const updRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .input('status', sql.VarChar(10), d.status)
        .input('corrective_action', sql.NVarChar(300), d.corrective_action ?? null)
        .input('repair_cost', sql.Decimal(16, 2), d.repair_cost ?? null)
        .input('finish_date', sql.VarChar(10), finishDateVal)
        .query(`
          UPDATE garment.maintenances
          SET status = @status,
              corrective_action = COALESCE(@corrective_action, corrective_action),
              repair_cost = COALESCE(@repair_cost, repair_cost),
              finish_date = COALESCE(DATEADD(SECOND, 86399, CAST(@finish_date AS DATETIME2(0))), finish_date)
          WHERE id = @id;
          SELECT * FROM garment.maintenances WHERE id = @id;
        `);
      const row = updRes.recordset[0] as Record<string, unknown>;

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.UBAH,
        resource_type: 'garment.maintenances',
        resource_id: id,
        old_values: { status: existing.status },
        new_values: { status: d.status, corrective_action: d.corrective_action ?? null, repair_cost: d.repair_cost ?? null },
        device,
        ip_address,
      });

      return row;
    }, 'smbd');

    sendSuccess(res, updated, `Status maintenance diubah menjadi ${d.status}.`);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;
