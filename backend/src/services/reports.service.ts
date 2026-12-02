import { ReportRepository } from '../repositories/reports.repository';
import { REPORT_PERIOD, type ProductionReportQuery } from '../schemas/reports.schema';
import { BaseService } from './base.service';

const iso = (d: Date) => d.toISOString().slice(0, 10);

// Rentang tanggal dari jenis periode + tanggal acuan.
// HARIAN = hari itu, MINGGUAN = Senin s.d. Minggu yang memuat tanggal itu, BULANAN = bulan itu.
export function periodRange(period: ProductionReportQuery['period'], date: string): { start: string; end: string } {
  const ref = new Date(`${date}T00:00:00Z`);
  if (period === REPORT_PERIOD.HARIAN) return { start: date, end: date };
  if (period === REPORT_PERIOD.MINGGUAN) {
    const offset = (ref.getUTCDay() + 6) % 7; // Senin = 0
    const start = new Date(ref);
    start.setUTCDate(ref.getUTCDate() - offset);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return { start: iso(start), end: iso(end) };
  }
  const start = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
  const end = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + 1, 0));
  return { start: iso(start), end: iso(end) };
}

export class ReportService extends BaseService {
  private readonly repo = new ReportRepository();

  async production(query: ProductionReportQuery) {
    const range = periodRange(query.period, query.date);
    const rows = await this.repo.production(range.start, range.end);
    return { period: query.period, ...range, rows };
  }
}
