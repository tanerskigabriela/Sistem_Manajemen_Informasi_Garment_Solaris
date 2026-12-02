import { z } from 'zod';
import { MSG } from '../errors/order.errors';

// FSD 2.14 AF-2 Rekap Produksi (SCR-15): jenis periode + tanggal acuan, keduanya wajib (ERR-VAL-01)
export const REPORT_PERIOD = {
  HARIAN: 'HARIAN',
  MINGGUAN: 'MINGGUAN',
  BULANAN: 'BULANAN',
} as const;

export const productionReportQuery = z.object({
  period: z.enum(
    [REPORT_PERIOD.HARIAN, REPORT_PERIOD.MINGGUAN, REPORT_PERIOD.BULANAN],
    {
      errorMap: () => ({ message: MSG.REQUIRED }),
    },
  ),
  date: z
    .string({ required_error: MSG.REQUIRED })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD.")
    // Tanggal harus benar-benar ada di kalender (2026-13-01 atau 2026-02-30 ditolak dengan ERR-VAL-01)
    .refine((d) => {
      const t = new Date(`${d}T00:00:00Z`);
      return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
    }, "Tanggal tidak valid."),
});

export type ProductionReportQuery = z.infer<typeof productionReportQuery>;
