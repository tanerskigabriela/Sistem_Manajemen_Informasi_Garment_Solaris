import sql from 'mssql';
import { SPK_STATUS } from '../constants';
import type { DashboardQuery } from '../schemas/shipments.schema';
import { BaseRepository } from './base.repository';

// Dashboard Pimpinan (FSD 2.14) dari view v_dashboard_orders (09), yang memakai fungsi progres milik C.

export interface DashboardRow {
  order_id: string;
  order_code: string;
  buyer_name: string;
  deadline: string;
  status: string;
  completion_pct: number;
  time_pct: number;
  reject_pct: number;
  is_at_risk: boolean;
  is_over_reject: boolean;
  remaining_shipment: number;
}

// Rincian style untuk bagian "Style (kode order)" di SCR-14
export interface DashboardStyleRow {
  order_detail_id: string;
  item_code: string;
  item_name: string;
  buyer_style_name: string | null;
  color: string;
  is_at_risk: boolean;
  is_over_reject: boolean;
  completion_pct: number;
  reject_pct: number;
  first_approved_at: string | null;
  deadline: string;
}

// Progres per style per tahap dari v_style_progress milik C (SPK yang disetujui saja)
export interface DashboardStageRow {
  order_detail_id: string;
  stage_code: string;
  stage_name: string;
  sequence: number;
  spk_qty: number;
  cumulative_done: number;
  cumulative_passed: number | null;
  failed: number | null;
  remaining: number;
}

export class DashboardRepository extends BaseRepository<DashboardRow> {
  constructor() {
    super('garment.v_dashboard_orders');
  }

  // Order berisiko tampil paling atas, lalu yang deadline-nya paling dekat
  async findAll(options: { filters?: DashboardQuery } = {}): Promise<DashboardRow[]> {
    const pool = await this.getPool();
    const request = pool.request();
    let where = '';
    if (options.filters?.status) {
      request.input('status', sql.VarChar(20), options.filters.status);
      where = 'WHERE status = @status';
    }
    const result = await request.query<DashboardRow>(`
      SELECT order_id, order_code, buyer_name, CONVERT(CHAR(10), deadline, 23) AS deadline, status,
             completion_pct, time_pct, reject_pct, is_at_risk, is_over_reject, remaining_shipment
      FROM garment.v_dashboard_orders ${where}
      ORDER BY is_at_risk DESC, is_over_reject DESC, deadline ASC`);
    return result.recordset;
  }

  // FSD 2.14 langkah 3: per style, progres dan sisa per tahap + persentase selesai dan reject (fungsi milik C)
  async findStyles(orderId: string): Promise<{ styles: DashboardStyleRow[]; stages: DashboardStageRow[] }> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('order_id', sql.UniqueIdentifier, orderId)
      .input('spk_ok', sql.VarChar(20), SPK_STATUS.DISETUJUI)
      .query(`
        SELECT d.id AS order_detail_id, i.item_code, i.item_name, i.buyer_style_name, d.color,
               d.is_at_risk, d.is_over_reject,
               garment.fn_detail_completion_pct(d.id) AS completion_pct,
               garment.fn_reject_pct(d.id) AS reject_pct,
               (SELECT MIN(s.approved_at) FROM garment.spk s
                WHERE s.order_detail_id = d.id AND s.status = @spk_ok) AS first_approved_at,
               CONVERT(CHAR(10), o.deadline, 23) AS deadline
        FROM garment.order_details d
        JOIN garment.orders o ON o.id = d.order_id
        JOIN garment.items i ON i.id = d.item_id
        WHERE d.order_id = @order_id
        ORDER BY i.item_code, d.color;

        SELECT v.order_detail_id, v.stage_code, st.stage_name, v.sequence,
               SUM(v.spk_qty) AS spk_qty, SUM(v.cumulative_done) AS cumulative_done,
               SUM(v.cumulative_passed) AS cumulative_passed, SUM(v.failed) AS failed,
               SUM(v.remaining) AS remaining
        FROM garment.v_style_progress v
        JOIN garment.production_stages st ON st.stage_code = v.stage_code
        WHERE v.order_id = @order_id AND v.spk_status = @spk_ok
        GROUP BY v.order_detail_id, v.stage_code, st.stage_name, v.sequence
        ORDER BY v.sequence;`);
    const sets = result.recordsets as unknown as [DashboardStyleRow[], DashboardStageRow[]];
    return { styles: sets[0], stages: sets[1] };
  }

  async findById(orderId: string): Promise<DashboardRow | null> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input('id', sql.UniqueIdentifier, orderId)
      .query<DashboardRow>(`
        SELECT order_id, order_code, buyer_name, CONVERT(CHAR(10), deadline, 23) AS deadline, status,
               completion_pct, time_pct, reject_pct, is_at_risk, is_over_reject, remaining_shipment
        FROM garment.v_dashboard_orders WHERE order_id = @id`);
    return result.recordset[0] ?? null;
  }
}
