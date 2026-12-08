import { ORDER_STATUS, ROLE, SPK_STATUS } from '../constants';
import type { SpkContext } from '../repositories/spk.repository';
import type { Actor } from '../utils/actor';
import { AppError } from '../utils/errors';

/** Pemeriksaan bersama progres (FSD-2.12) dan hasil QC (FSD-2.13). */
export function assertSpkFound(ctx: SpkContext | null): SpkContext {
  if (!ctx) throw new AppError(404, 'ERR-SYS-02', 'SPK tidak ditemukan.');
  return ctx;
}

/** Status order yang final: progres dan hasil QC tidak boleh dicatat lagi (RB-23, kontrak 14.5). */
const FINAL_ORDER_STATUSES: readonly string[] = [
  ORDER_STATUS.DIBATALKAN,
  ORDER_STATUS.DITOLAK,
  ORDER_STATUS.DITARIK,
];

/**
 * RB-23: order DIBATALKAN, DITOLAK, atau DITARIK ditolak dengan ERR-ORD-05 (kontrak 14.5).
 * RB-40: selain itu, hanya SPK DISETUJUI yang boleh dicatat (ERR-PRG-01).
 */
export function assertRecordable(ctx: SpkContext): void {
  if (FINAL_ORDER_STATUSES.includes(ctx.order_status)) {
    throw new AppError(409, 'ERR-ORD-05', 'Order ini bersifat final dan hanya dapat dilihat.');
  }
  if (ctx.spk_status !== SPK_STATUS.DISETUJUI) {
    throw new AppError(
      409,
      'ERR-PRG-01',
      'Pencatatan hanya dapat dilakukan untuk SPK yang disetujui.',
    );
  }
}

/** ERR-VAL-09: jumlah tidak boleh negatif. */
export function assertNotNegative(field: string, value: number): void {
  if (value < 0) {
    throw new AppError(422, 'ERR-VAL-09', 'Nilai tidak boleh negatif.', [
      { field, message: 'Nilai tidak boleh negatif.' },
    ]);
  }
}

/** RB-35: Supervisor dan QC hanya melihat SPK yang sudah disetujui. */
export function canSeeSpk(actor: Actor, spkStatus: string): boolean {
  if (actor.role_code === ROLE.SPV || actor.role_code === ROLE.QC) {
    return spkStatus === SPK_STATUS.DISETUJUI;
  }
  return true;
}
