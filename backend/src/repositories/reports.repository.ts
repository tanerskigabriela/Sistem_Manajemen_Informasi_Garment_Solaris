import sql from 'mssql';
import { INSPECTION_TYPE, SPK_STATUS } from '../constants';
import { BaseRepository } from './base.repository';

// Rekap produksi (FSD 2.14 AF-2, SCR-15). Dibaca dari production_progress dan qc_results milik C,
// hanya SPK yang disetujui dan QC INLINE/FINAL (filter yang sama dengan halaman Progres).
// Kumulatif dan sisa diambil dari v_style_progress (sampai saat ini).

export interface ProductionReportRow {
  order_id: string;
  order_code: string;
  order_detail_id: string;
  item_code: string;
  color: string;
  stage_code: string;
  stage_name: string;
  sequence: number;
  qty_period: number;
  passed_period: number | null;
  cumulative_done: number;
  remaining: number;
}

export class ReportRepository extends BaseRepository<ProductionReportRow> {
  constructor() {
    super('garment.production_progress');
  }

  async production(start: string, end: string): Promise<ProductionReportRow[]> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('start', sql.Date, start)
      .input('end', sql.Date, end)
      .input('spk_ok', sql.VarChar(20), SPK_STATUS.DISETUJUI)
      .input('inline', sql.VarChar(8), INSPECTION_TYPE.INLINE)
      .input('final', sql.VarChar(8), INSPECTION_TYPE.FINAL)
      .query<ProductionReportRow>(`
        WITH prog AS (
          SELECT pp.spk_id, pp.stage_code, SUM(pp.qty_done) AS qty_period
          FROM garment.production_progress pp
          JOIN garment.spk s ON s.id = pp.spk_id AND s.status = @spk_ok
          WHERE pp.work_date BETWEEN @start AND @end
          GROUP BY pp.spk_id, pp.stage_code
        ),
        qc AS (
          SELECT q.spk_id, q.stage_code, SUM(q.qty_passed) AS passed_period
          FROM garment.qc_results q
          JOIN garment.spk s ON s.id = q.spk_id AND s.status = @spk_ok
          WHERE q.inspection_type IN (@inline, @final) AND q.check_date BETWEEN @start AND @end
          GROUP BY q.spk_id, q.stage_code
        ),
        keys AS (
          SELECT spk_id, stage_code FROM prog
          UNION
          SELECT spk_id, stage_code FROM qc
        )
        SELECT o.id AS order_id, o.order_code, d.id AS order_detail_id, i.item_code, d.color,
               st.stage_code, st.stage_name, st.[sequence] AS sequence,
               SUM(ISNULL(p.qty_period, 0)) AS qty_period,
               SUM(qc.passed_period) AS passed_period,
               SUM(ISNULL(v.cumulative_done, 0)) AS cumulative_done,
               SUM(ISNULL(v.remaining, 0)) AS remaining
        FROM keys k
        JOIN garment.spk s ON s.id = k.spk_id
        JOIN garment.order_details d ON d.id = s.order_detail_id
        JOIN garment.orders o ON o.id = d.order_id
        JOIN garment.items i ON i.id = d.item_id
        JOIN garment.production_stages st ON st.stage_code = k.stage_code
        LEFT JOIN prog p ON p.spk_id = k.spk_id AND p.stage_code = k.stage_code
        LEFT JOIN qc ON qc.spk_id = k.spk_id AND qc.stage_code = k.stage_code
        LEFT JOIN garment.v_style_progress v ON v.spk_id = k.spk_id AND v.stage_code = k.stage_code
        GROUP BY o.id, o.order_code, d.id, i.item_code, d.color, st.stage_code, st.stage_name, st.[sequence]
        ORDER BY o.order_code, i.item_code, d.color, st.[sequence]`);
    return result.recordset;
  }

  async findAll(): Promise<ProductionReportRow[]> {
    return [];
  }

  async findById(): Promise<ProductionReportRow | null> {
    return null;
  }
}
