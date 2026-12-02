import { ORDER_STATUS } from '../constants';
import { notFound } from '../errors/order.errors';
import { DashboardRepository } from '../repositories/dashboard.repository';
import type { DashboardQuery } from '../schemas/shipments.schema';
import { BaseService } from './base.service';

// FSD 2.14 Dashboard Pimpinan
export class DashboardService extends BaseService {
  private readonly repo = new DashboardRepository();

  async get(query: DashboardQuery) {
    const orders = await this.repo.findAll({ filters: query });

    // Kartu ringkasan dihitung dari baris yang sama dengan tabel, supaya angkanya selalu cocok
    const count = (status: string) => orders.filter((o) => o.status === status).length;
    const summary = {
      total_orders: orders.length,
      waiting_approval: count(ORDER_STATUS.MENUNGGU_PERSETUJUAN),
      approved: count(ORDER_STATUS.DISETUJUI),
      in_production: count(ORDER_STATUS.DALAM_PRODUKSI),
      finished: count(ORDER_STATUS.SELESAI),
      cancelled: count(ORDER_STATUS.DIBATALKAN),
      at_risk: orders.filter((o) => o.is_at_risk).length,
      over_reject: orders.filter((o) => o.is_over_reject).length,
    };
    return { summary, orders };
  }

  // Rincian style satu order (FSD 2.14 langkah 3-4).
  // % waktu per style = hari sejak SPK pertama disetujui / hari sampai deadline (0-100).
  async styles(orderId: string) {
    const order = await this.repo.findById(orderId);
    if (!order) throw notFound();
    const { styles, stages } = await this.repo.findStyles(orderId);
    const DAY = 24 * 60 * 60 * 1000;
    const now = Date.now();
    return styles.map((s) => {
      let time_pct: number | null = null;
      if (s.first_approved_at) {
        const start = new Date(s.first_approved_at).getTime();
        const end = new Date(`${s.deadline}T23:59:59`).getTime();
        const span = Math.max(end - start, DAY);
        time_pct = Math.round(Math.min(100, Math.max(0, ((now - start) / span) * 100)) * 100) / 100;
      }
      const own = stages
        .filter((t) => t.order_detail_id === s.order_detail_id)
        .map((t) => ({
          stage_code: t.stage_code,
          stage_name: t.stage_name,
          sequence: t.sequence,
          spk_qty: t.spk_qty,
          done: t.cumulative_done,
          passed: t.cumulative_passed,
          failed: t.failed,
          remaining: t.remaining,
          done_pct: t.spk_qty > 0 ? Math.round(Math.min(100, (t.cumulative_done / t.spk_qty) * 100) * 100) / 100 : 0,
        }));
      const { first_approved_at: _first, deadline: _deadline, ...style } = s;
      return { ...style, time_pct, has_spk: own.length > 0, stages: own };
    });
  }
}
