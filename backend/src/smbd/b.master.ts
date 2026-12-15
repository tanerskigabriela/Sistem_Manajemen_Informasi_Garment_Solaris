import { Router, type NextFunction, type Request, type Response } from 'express';
import sql from 'mssql';
import { z } from 'zod';
import { ACTION_TYPE, PAYMENT_METHOD } from '../constants';
import { logActivity } from '../utils/activity-log';
import type { FieldError } from '../utils/errors';
import { getRequestMeta } from '../utils/request-meta';
import { sendSuccess } from '../utils/response';
import { withTransaction } from '../utils/transaction';
import { getSmbdActor } from './context';
import { createCrudRouter } from './crud';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';

const router = Router();

// 1. Level Order — PUT /smbd/order-levels/:level_code/payment-methods (sebelum CRUD)
const paymentMethodsSchema = z.object({
  methods: z
    .array(z.enum(PAYMENT_METHOD))
    .min(1, 'Minimal satu metode pembayaran harus dipilih.'),
});

router.put(
  '/order-levels/:level_code/payment-methods',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const levelCode = req.params.level_code;
      const parsed = paymentMethodsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'methods',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const uniqueMethods = Array.from(new Set(parsed.data.methods));
      const { device, ip_address } = getRequestMeta(req);

      const updated = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);
        const existsRes = await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query(`SELECT level_code FROM garment.order_levels WHERE level_code = @level_code;`);
        if (!existsRes.recordset[0]) {
          throw smbdError(SMBD_ERROR.NOT_FOUND, 'Level order tidak ditemukan.');
        }

        const oldRes = await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query<{ payment_method: string }>(
            `SELECT payment_method FROM garment.order_level_payment_methods WHERE level_code = @level_code ORDER BY payment_method;`,
          );
        const oldMethods = oldRes.recordset.map((r) => r.payment_method);

        await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query(`DELETE FROM garment.order_level_payment_methods WHERE level_code = @level_code;`);

        for (const method of uniqueMethods) {
          await new sql.Request(tx)
            .input('level_code', sql.VarChar(13), levelCode)
            .input('payment_method', sql.VarChar(8), method)
            .query(`
              INSERT INTO garment.order_level_payment_methods (level_code, payment_method)
              VALUES (@level_code, @payment_method);
            `);
        }

        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.UBAH,
          resource_type: 'garment.order_level_payment_methods',
          resource_id: levelCode.slice(0, 36),
          old_values: { _key: { level_code: levelCode }, methods: oldMethods },
          new_values: { _key: { level_code: levelCode }, methods: uniqueMethods },
          device,
          ip_address,
        });

        return { level_code: levelCode, methods: uniqueMethods };
      }, 'smbd');

      sendSuccess(res, updated, 'Metode pembayaran level order berhasil diperbarui.');
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

// 1b. Level Order — PUT /smbd/order-levels/:level_code/full
//     Menyimpan data level dan metode pembayaran dalam SATU transaksi
//     (berhasil semua atau gagal semua).
const orderLevelFullSchema = z.object({
  level_name: z.string().trim().min(1, 'Nama level wajib diisi.').max(30),
  standard_lead_time_days: z.coerce.number().int().min(0, 'Lead time tidak boleh negatif.').max(32767),
  minimum_order_qty: z.coerce.number().int().min(0, 'MOQ tidak boleh negatif.'),
  vat_treatment: z.enum(['PPN', 'PPN_0']),
  min_down_payment_pct: z.coerce.number().min(0).max(100, 'Minimal DP 0 sampai 100.'),
  requires_export_document: z.coerce.boolean(),
  methods: z
    .array(z.enum(PAYMENT_METHOD))
    .min(1, 'Minimal satu metode pembayaran harus dipilih.'),
});

router.put(
  '/order-levels/:level_code/full',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const levelCode = req.params.level_code;
      const parsed = orderLevelFullSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const d = parsed.data;
      const uniqueMethods = Array.from(new Set(d.methods));
      const { device, ip_address } = getRequestMeta(req);

      const updated = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);

        const oldRes = await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query(`SELECT * FROM garment.order_levels WHERE level_code = @level_code;`);
        const oldRow = oldRes.recordset[0] as Record<string, unknown> | undefined;
        if (!oldRow) {
          throw smbdError(SMBD_ERROR.NOT_FOUND, 'Level order tidak ditemukan.');
        }

        const oldMethodsRes = await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query<{ payment_method: string }>(
            `SELECT payment_method FROM garment.order_level_payment_methods WHERE level_code = @level_code ORDER BY payment_method;`,
          );
        const oldMethods = oldMethodsRes.recordset.map((r) => r.payment_method);

        await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .input('level_name', sql.NVarChar(30), d.level_name)
          .input('lead', sql.SmallInt, d.standard_lead_time_days)
          .input('moq', sql.Int, d.minimum_order_qty)
          .input('vat', sql.VarChar(5), d.vat_treatment)
          .input('min_dp', sql.Decimal(5, 2), d.min_down_payment_pct)
          .input('req_export', sql.Bit, d.requires_export_document)
          .query(`
            UPDATE garment.order_levels
            SET level_name = @level_name,
                standard_lead_time_days = @lead,
                minimum_order_qty = @moq,
                vat_treatment = @vat,
                min_down_payment_pct = @min_dp,
                requires_export_document = @req_export
            WHERE level_code = @level_code;
          `);

        await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query(`DELETE FROM garment.order_level_payment_methods WHERE level_code = @level_code;`);

        for (const method of uniqueMethods) {
          await new sql.Request(tx)
            .input('level_code', sql.VarChar(13), levelCode)
            .input('payment_method', sql.VarChar(8), method)
            .query(`
              INSERT INTO garment.order_level_payment_methods (level_code, payment_method)
              VALUES (@level_code, @payment_method);
            `);
        }

        const newRes = await new sql.Request(tx)
          .input('level_code', sql.VarChar(13), levelCode)
          .query(`SELECT * FROM garment.order_levels WHERE level_code = @level_code;`);
        const newRow = newRes.recordset[0] as Record<string, unknown>;

        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.UBAH,
          resource_type: 'garment.order_levels',
          resource_id: levelCode.slice(0, 36),
          old_values: { _key: { level_code: levelCode }, ...oldRow, payment_methods: oldMethods },
          new_values: { _key: { level_code: levelCode }, ...newRow, payment_methods: uniqueMethods },
          device,
          ip_address,
        });

        return { ...newRow, payment_methods: uniqueMethods };
      }, 'smbd');

      sendSuccess(res, updated, `Level order ${levelCode} berhasil diperbarui.`);
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

router.use(
  createCrudRouter({
    path: 'order-levels',
    table: 'garment.order_levels',
    resourceType: 'garment.order_levels',
    pk: ['level_code'],
    columns: [
      { name: 'level_code', label: 'Kode Level', type: 'string', required: true, readOnlyOnEdit: true },
      { name: 'level_name', label: 'Nama Level', type: 'string', required: true, max: 30 },
      { name: 'standard_lead_time_days', label: 'Lead Time (Hari)', type: 'int', required: true, min: 0 },
      { name: 'minimum_order_qty', label: 'MOQ (pcs)', type: 'int', required: true, min: 0 },
      { name: 'vat_treatment', label: 'Perlakuan PPN', type: 'string', required: true, enum: ['PPN', 'PPN_0'] },
      { name: 'min_down_payment_pct', label: 'Min. DP (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'requires_export_document', label: 'Dokumen Ekspor', type: 'bit', required: true },
    ],
    listSql: `
      SELECT ol.*,
             ISNULL((
               SELECT STRING_AGG(pm.payment_method, ', ') WITHIN GROUP (ORDER BY pm.payment_method)
               FROM garment.order_level_payment_methods pm
               WHERE pm.level_code = ol.level_code
             ), '') AS payment_methods
      FROM garment.order_levels ol
    `,
    searchColumns: ['level_code', 'level_name'],
    orderBy: 'level_code ASC',
    allowCreate: false,
    allowUpdate: true,
    allowDelete: false,
  }),
);

// 2. Kebijakan Pembatalan (cancellation_policies)
router.use(
  createCrudRouter({
    path: 'cancellation-policies',
    table: 'garment.cancellation_policies',
    resourceType: 'garment.cancellation_policies',
    pk: ['id'],
    columns: [
      { name: 'level_code', label: 'Level Order', type: 'string', required: true, options: 'order-levels' },
      { name: 'stage_code', label: 'Tahap Produksi', type: 'string', options: 'stages' },
      { name: 'request_deadline_days', label: 'Batas Ajukan (Hari)', type: 'int', required: true, min: 0 },
      { name: 'penalty_pct', label: 'Denda (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'down_payment_refund_pct', label: 'Refund DP (%)', type: 'decimal', required: true, min: 0, max: 100 },
      { name: 'material_owned_by_buyer', label: 'Bahan Milik Buyer', type: 'bit', required: true },
      { name: 'valid_from', label: 'Berlaku Dari', type: 'date', required: true },
      { name: 'valid_until', label: 'Berlaku Sampai', type: 'date' },
    ],
    listSql: `
      SELECT cp.*,
             ISNULL(ps.stage_name, N'Sebelum Produksi') AS stage_label
      FROM garment.cancellation_policies cp
      LEFT JOIN garment.production_stages ps ON ps.stage_code = cp.stage_code
    `,
    searchColumns: ['level_code', 'stage_label'],
    filters: ['level_code', 'stage_code'],
    orderBy: 'level_code ASC, valid_from DESC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: true,
  }),
);

// 3. Ekspedisi — PUT /smbd/expeditions/:id/transport-modes (sebelum CRUD)
const transportModesSchema = z.object({
  modes: z
    .array(z.enum(['DARAT', 'LAUT', 'UDARA']))
    .min(1, 'Minimal satu moda transportasi harus dipilih.'),
});

router.put(
  '/expeditions/:id/transport-modes',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id;
      if (!z.string().uuid().safeParse(id).success) {
        throw smbdError(SMBD_ERROR.NOT_FOUND, 'Ekspedisi tidak ditemukan.');
      }
      const parsed = transportModesSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const errors: FieldError[] = parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'modes',
          message: i.message,
        }));
        throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
      }

      const uniqueModes = Array.from(new Set(parsed.data.modes));
      const { device, ip_address } = getRequestMeta(req);

      const updated = await withTransaction(async (tx) => {
        const actor = await getSmbdActor(tx, res);
        const existsRes = await new sql.Request(tx)
          .input('id', sql.UniqueIdentifier, id)
          .query(`SELECT id FROM garment.expeditions WHERE id = @id;`);
        if (!existsRes.recordset[0]) {
          throw smbdError(SMBD_ERROR.NOT_FOUND, 'Ekspedisi tidak ditemukan.');
        }

        const oldRes = await new sql.Request(tx)
          .input('id', sql.UniqueIdentifier, id)
          .query<{ transport_mode: string }>(
            `SELECT transport_mode FROM garment.expedition_transport_modes WHERE expedition_id = @id ORDER BY transport_mode;`,
          );
        const oldModes = oldRes.recordset.map((r) => r.transport_mode);

        await new sql.Request(tx)
          .input('id', sql.UniqueIdentifier, id)
          .query(`DELETE FROM garment.expedition_transport_modes WHERE expedition_id = @id;`);

        for (const mode of uniqueModes) {
          await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .input('mode', sql.VarChar(6), mode)
            .query(`
              INSERT INTO garment.expedition_transport_modes (expedition_id, transport_mode)
              VALUES (@id, @mode);
            `);
        }

        await logActivity(tx, {
          user_id: actor.user_id,
          username: actor.username,
          action_type: ACTION_TYPE.UBAH,
          resource_type: 'garment.expedition_transport_modes',
          resource_id: id.slice(0, 36),
          old_values: { _key: { expedition_id: id }, modes: oldModes },
          new_values: { _key: { expedition_id: id }, modes: uniqueModes },
          device,
          ip_address,
        });

        return { expedition_id: id, modes: uniqueModes };
      }, 'smbd');

      sendSuccess(res, updated, 'Moda transportasi ekspedisi berhasil diperbarui.');
    } catch (err) {
      next(mapSmbdSqlError(err) ?? err);
    }
  },
);

// 3b. Ekspedisi — POST /smbd/expeditions/full dan PUT /smbd/expeditions/:id/full
//     Menyimpan data ekspedisi dan moda transportasi dalam SATU transaksi.
const expeditionFullSchema = z.object({
  expedition_name: z.string().trim().min(1, 'Nama ekspedisi wajib diisi.').max(100),
  partner_type: z.enum(['EKSPEDISI', 'FORWARDER', 'KURIR']),
  coverage: z.enum(['DOMESTIK', 'INTERNASIONAL', 'KEDUANYA']),
  contact_name: z.string().trim().min(1, 'Nama kontak wajib diisi.').max(100),
  phone: z.string().trim().min(1, 'Telepon wajib diisi.').max(20),
  email: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.string().trim().email('Format email tidak valid.').max(100).nullable(),
  ),
  modes: z
    .array(z.enum(['DARAT', 'LAUT', 'UDARA']))
    .min(1, 'Minimal satu moda transportasi harus dipilih.'),
});

type ExpeditionFull = z.infer<typeof expeditionFullSchema>;

function parseExpeditionFull(body: unknown): ExpeditionFull {
  const parsed = expeditionFullSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const errors: FieldError[] = parsed.error.issues.map((i) => ({
      field: i.path.join('.') || 'body',
      message: i.message,
    }));
    throw smbdError(SMBD_ERROR.VALIDATION, undefined, errors);
  }
  return parsed.data;
}

async function replaceTransportModes(
  tx: sql.Transaction,
  expeditionId: string,
  modes: string[],
): Promise<void> {
  await new sql.Request(tx)
    .input('id', sql.UniqueIdentifier, expeditionId)
    .query(`DELETE FROM garment.expedition_transport_modes WHERE expedition_id = @id;`);
  for (const mode of modes) {
    await new sql.Request(tx)
      .input('id', sql.UniqueIdentifier, expeditionId)
      .input('mode', sql.VarChar(6), mode)
      .query(`
        INSERT INTO garment.expedition_transport_modes (expedition_id, transport_mode)
        VALUES (@id, @mode);
      `);
  }
}

function bindExpeditionFields(request: sql.Request, d: ExpeditionFull): sql.Request {
  return request
    .input('expedition_name', sql.NVarChar(100), d.expedition_name)
    .input('partner_type', sql.VarChar(10), d.partner_type)
    .input('coverage', sql.VarChar(13), d.coverage)
    .input('contact_name', sql.NVarChar(100), d.contact_name)
    .input('phone', sql.VarChar(20), d.phone)
    .input('email', sql.VarChar(100), d.email);
}

router.post('/expeditions/full', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const d = parseExpeditionFull(req.body);
    const uniqueModes = Array.from(new Set(d.modes));
    const { device, ip_address } = getRequestMeta(req);

    const created = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);

      const insRes = await bindExpeditionFields(new sql.Request(tx), d).query<{ id: string }>(`
        DECLARE @new TABLE (id UNIQUEIDENTIFIER);
        INSERT INTO garment.expeditions (expedition_name, partner_type, coverage, contact_name, phone, email)
        OUTPUT INSERTED.id INTO @new (id)
        VALUES (@expedition_name, @partner_type, @coverage, @contact_name, @phone, @email);
        SELECT CAST(id AS VARCHAR(36)) AS id FROM @new;
      `);
      const newId = insRes.recordset[0]?.id;
      if (!newId) {
        throw smbdError(SMBD_ERROR.RULE_REJECTED, 'Ekspedisi gagal disimpan.');
      }

      await replaceTransportModes(tx, newId, uniqueModes);

      const rowRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, newId)
        .query(`SELECT * FROM garment.expeditions WHERE id = @id;`);
      const row = rowRes.recordset[0] as Record<string, unknown>;

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: 'garment.expeditions',
        resource_id: newId.slice(0, 36),
        new_values: { _key: { id: newId }, ...row, transport_modes: uniqueModes },
        device,
        ip_address,
      });

      return { ...row, transport_modes: uniqueModes };
    }, 'smbd');

    sendSuccess(res, created, 'Ekspedisi berhasil ditambahkan.', undefined, 201);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

router.put('/expeditions/:id/full', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id;
    if (!z.string().uuid().safeParse(id).success) {
      throw smbdError(SMBD_ERROR.NOT_FOUND, 'Ekspedisi tidak ditemukan.');
    }
    const d = parseExpeditionFull(req.body);
    const uniqueModes = Array.from(new Set(d.modes));
    const { device, ip_address } = getRequestMeta(req);

    const updated = await withTransaction(async (tx) => {
      const actor = await getSmbdActor(tx, res);

      const oldRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query(`SELECT * FROM garment.expeditions WHERE id = @id;`);
      const oldRow = oldRes.recordset[0] as Record<string, unknown> | undefined;
      if (!oldRow) {
        throw smbdError(SMBD_ERROR.NOT_FOUND, 'Ekspedisi tidak ditemukan.');
      }

      const oldModesRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query<{ transport_mode: string }>(
          `SELECT transport_mode FROM garment.expedition_transport_modes WHERE expedition_id = @id ORDER BY transport_mode;`,
        );
      const oldModes = oldModesRes.recordset.map((r) => r.transport_mode);

      await bindExpeditionFields(new sql.Request(tx), d)
        .input('id', sql.UniqueIdentifier, id)
        .query(`
          UPDATE garment.expeditions
          SET expedition_name = @expedition_name,
              partner_type = @partner_type,
              coverage = @coverage,
              contact_name = @contact_name,
              phone = @phone,
              email = @email
          WHERE id = @id;
        `);

      await replaceTransportModes(tx, id, uniqueModes);

      const newRes = await new sql.Request(tx)
        .input('id', sql.UniqueIdentifier, id)
        .query(`SELECT * FROM garment.expeditions WHERE id = @id;`);
      const newRow = newRes.recordset[0] as Record<string, unknown>;

      await logActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.UBAH,
        resource_type: 'garment.expeditions',
        resource_id: id.slice(0, 36),
        old_values: { _key: { id }, ...oldRow, transport_modes: oldModes },
        new_values: { _key: { id }, ...newRow, transport_modes: uniqueModes },
        device,
        ip_address,
      });

      return { ...newRow, transport_modes: uniqueModes };
    }, 'smbd');

    sendSuccess(res, updated, 'Ekspedisi berhasil diperbarui.');
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

router.use(
  createCrudRouter({
    path: 'expeditions',
    table: 'garment.expeditions',
    resourceType: 'garment.expeditions',
    pk: ['id'],
    columns: [
      { name: 'expedition_name', label: 'Nama Ekspedisi', type: 'string', required: true, max: 100 },
      { name: 'partner_type', label: 'Jenis Mitra', type: 'string', required: true, enum: ['EKSPEDISI', 'FORWARDER', 'KURIR'] },
      { name: 'coverage', label: 'Cakupan', type: 'string', required: true, enum: ['DOMESTIK', 'INTERNASIONAL', 'KEDUANYA'] },
      { name: 'contact_name', label: 'Kontak', type: 'string', required: true, max: 100 },
      { name: 'phone', label: 'Telepon', type: 'string', required: true, max: 20 },
      { name: 'email', label: 'Email', type: 'string', max: 100 },
    ],
    listSql: `
      SELECT ex.*,
             ISNULL((
               SELECT STRING_AGG(tm.transport_mode, ', ') WITHIN GROUP (ORDER BY tm.transport_mode)
               FROM garment.expedition_transport_modes tm
               WHERE tm.expedition_id = ex.id
             ), '') AS transport_modes
      FROM garment.expeditions ex
    `,
    searchColumns: ['expedition_name', 'contact_name', 'phone'],
    filters: ['partner_type', 'coverage'],
    orderBy: 'is_active DESC, expedition_name ASC',
    allowCreate: true,
    allowUpdate: true,
    allowDelete: false,
    softDelete: 'is_active',
  }),
);

export default router;
