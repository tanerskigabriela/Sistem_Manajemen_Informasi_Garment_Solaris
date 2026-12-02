import type { NextFunction, Request, Response } from 'express';
import type { ProductionReportQuery } from '../schemas/reports.schema';
import { ReportService } from '../services/reports.service';
import { sendSuccess } from '../utils/response';

const reports = new ReportService();

// FSD 2.14 AF-2 Rekap Produksi. Tidak ada data pada periode itu bukan error: rows [].
export async function getProductionReport(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(res, await reports.production(req.query as unknown as ProductionReportQuery));
  } catch (error) {
    next(error);
  }
}
