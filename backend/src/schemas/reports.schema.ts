import { z } from 'zod';
import { MSG } from '../errors/order.errors';

// FSD 2.14 AF-2 Rekap Produksi (SCR-15): jenis periode + tanggal acuan, keduanya wajib (ERR-VAL-01)
export const REPORT_PERIOD = {
  HARIAN: 'HARIAN',
  MINGGUAN: 'MINGGUAN',
  BULANAN: 'BULANAN',
} as const;

export const productionReportQuery = z.object({
  period: z.enum([REPORT_PERIOD.HARIAN, REPORT_PERIOD.MINGGUAN, REPORT_PERIOD.BULANAN], {
    errorMap: () => ({ message: MSG.REQUIRED }),
  }),
  date: z
    .string({ required_error: MSG.REQUIRED })
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD.'),
});

export type ProductionReportQuery = z.infer<typeof productionReportQuery>;
