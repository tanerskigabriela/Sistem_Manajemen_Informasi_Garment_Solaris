import type { Response } from 'express';
import sql from 'mssql';
import { SMBD_ERROR, smbdError } from './errors';

export interface SmbdActor {
  user_id: string;
  username: string;
  employee_id: string;
  factory_id: string;
}

/**
 * Mengambil identitas aktor SMBD di dalam transaksi yang sedang berjalan (S-07).
 * employee_id diambil lewat app.fn_employee_of_user(@user_id), factory_id dari garment.employees.
 */
export async function getSmbdActor(
  tx: sql.Transaction,
  res: Response,
): Promise<SmbdActor> {
  const user = res.req.user;
  if (!user) {
    throw smbdError(SMBD_ERROR.FORBIDDEN, 'Pengguna belum terautentikasi.');
  }

  const result = await new sql.Request(tx)
    .input('user_id', sql.UniqueIdentifier, user.id)
    .query<{ employee_id: string; factory_id: string }>(`
      DECLARE @emp_id UNIQUEIDENTIFIER = app.fn_employee_of_user(@user_id);
      SELECT e.id AS employee_id, e.factory_id
      FROM garment.employees e
      WHERE e.id = @emp_id;
    `);

  const row = result.recordset[0];
  if (!row) {
    throw smbdError(
      SMBD_ERROR.FORBIDDEN,
      'Akun login tidak terhubung ke data karyawan.',
    );
  }

  return {
    user_id: user.id,
    username: user.username,
    employee_id: row.employee_id,
    factory_id: row.factory_id,
  };
}