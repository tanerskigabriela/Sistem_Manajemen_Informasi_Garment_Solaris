import { AppError, type FieldError } from '../utils/errors';
import { sqlErrorMessage, sqlErrorNumber } from '../utils/sql-error';
import { B_ERRORS, type SmbdErrorDef } from './b.errors';
import { C_ERRORS } from './c.errors';

export const SMBD_ERROR = {
  NOT_FOUND: {
    status: 404,
    code: 'ERR-SMBD-01',
    message: 'Data tidak ditemukan.',
  },
  VALIDATION: {
    status: 422,
    code: 'ERR-SMBD-02',
    message: 'Periksa kembali isian yang ditandai merah.',
  },
  DUPLICATE: {
    status: 409,
    code: 'ERR-SMBD-03',
    message: 'Data dengan nilai yang sama sudah ada.',
  },
  FK_CONFLICT: {
    status: 409,
    code: 'ERR-SMBD-04',
    message: 'Data masih dipakai data lain sehingga tidak dapat dihapus atau diubah.',
  },
  CHECK_FAIL: {
    status: 422,
    code: 'ERR-SMBD-05',
    message: 'Nilai tidak memenuhi aturan basis data.',
  },
  FORBIDDEN: {
    status: 403,
    code: 'ERR-SMBD-06',
    message: 'Akun basis data tidak memiliki izin untuk operasi ini.',
  },
  RULE_REJECTED: {
    status: 409,
    code: 'ERR-SMBD-07',
    message: 'Operasi ditolak oleh aturan basis data.',
  },
} as const;

export function smbdError(
  def: { status: number; code: string; message: string },
  messageOverride?: string,
  errors?: FieldError[],
): AppError {
  return new AppError(def.status, def.code, messageOverride ?? def.message, errors);
}

/**
 * Memetakan error SQL Server dan THROW 5xxxx dari SP/trigger menjadi AppError SMBD.
 * Mengembalikan AppError bila dikenali, atau null agar diteruskan ke error handler global (500 ERR-SYS-02).
 */
export function mapSmbdSqlError(err: unknown): AppError | null {
  if (err instanceof AppError) {
    return err;
  }

  const num = sqlErrorNumber(err);
  const msg = sqlErrorMessage(err).trim();

  // 1. Custom THROW 5xxxx dengan prefix "ERR-xxx-nn: pesan"
  const customMatch = msg.match(/^(ERR-[A-Z]+-\d+):\s*(.+)$/);
  if (customMatch) {
    const code = customMatch[1];
    const detail = customMatch[2].trim();
    const registered: SmbdErrorDef | undefined = B_ERRORS[code] ?? C_ERRORS[code];
    return new AppError(
      registered?.status ?? 422,
      code,
      detail || registered?.message || msg,
    );
  }

  // 2. Custom THROW 5xxxx tanpa prefix ERR- (mis. 51002 / 50040 RB-57)
  if (typeof num === 'number' && num >= 50000 && num < 60000) {
    return new AppError(
      SMBD_ERROR.RULE_REJECTED.status,
      SMBD_ERROR.RULE_REJECTED.code,
      msg || SMBD_ERROR.RULE_REJECTED.message,
    );
  }

  // 3. Error standar SQL Server
  if (num === 2627 || num === 2601) {
    return smbdError(SMBD_ERROR.DUPLICATE);
  }
  if (num === 547) {
    if (/REFERENCE/i.test(msg)) {
      return smbdError(SMBD_ERROR.FK_CONFLICT);
    }
    if (/CHECK/i.test(msg)) {
      return smbdError(SMBD_ERROR.CHECK_FAIL);
    }
    return smbdError(SMBD_ERROR.FK_CONFLICT);
  }
  if (num === 229 || num === 230) {
    return smbdError(SMBD_ERROR.FORBIDDEN);
  }

  return null;
}