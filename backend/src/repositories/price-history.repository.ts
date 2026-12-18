import sql from "mssql";
import type { PriceHistoryQuery } from "../schemas/orders.schema";
import { BaseRepository } from "./base.repository";

// Riwayat harga (FSD 2.5). Satu baris per style order per bahan;
// bahan diambil dari order_materials milik C (hanya dibaca).

export interface PriceHistoryRow {
  order_detail_id: string;
  order_id: string;
  order_code: string;
  order_date: string;
  order_status: string;
  scheme: string;
  currency: string;
  buyer_id: string;
  buyer_code: string;
  buyer_name: string;
  item_id: string;
  item_buyer_id: string | null;
  item_code: string;
  item_name: string;
  buyer_style_name: string | null;
  type_code: string;
  color: string;
  unit_price: number;
  discount_pct: number;
  material_name: string | null;
  material_price: number | null;
  material_unit: string | null;
  material_source: string | null;
}

export class PriceHistoryRepository extends BaseRepository<PriceHistoryRow> {
  constructor() {
    super("garment.order_details");
  }

  // Tanpa filter: 500 style order terbaru langsung tampil. Kata kunci mencari kode barang,
  // nama barang/style, atau nama/kode buyer. Filter lain dicocokkan persis.
  // Semua status ikut (termasuk Ditolak dan Ditarik), urut tanggal order terbaru.
  async search(filter: PriceHistoryQuery): Promise<PriceHistoryRow[]> {
    const pool = await this.getPool();
    const request = pool.request();
    const where: string[] = [];
    if (filter.q) {
      request.input("q", sql.NVarChar(102), `%${filter.q}%`);
      where.push(`(i.item_code LIKE @q OR i.item_name LIKE @q OR i.buyer_style_name LIKE @q
           OR b.buyer_name LIKE @q OR b.buyer_code LIKE @q)`);
    }
    if (filter.type_code) {
      request.input("type_code", sql.VarChar(2), filter.type_code);
      where.push("i.type_code = @type_code");
    }
    if (filter.status) {
      request.input("status", sql.VarChar(20), filter.status);
      where.push("o.status = @status");
    }
    if (filter.scheme) {
      request.input("scheme", sql.VarChar(3), filter.scheme);
      where.push("o.scheme = @scheme");
    }
    if (filter.date_from) {
      request.input("date_from", sql.Date, filter.date_from);
      where.push("o.order_date >= @date_from");
    }
    if (filter.date_to) {
      request.input("date_to", sql.Date, filter.date_to);
      where.push("o.order_date <= @date_to");
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    // TOP 500 dibatasi per style order (order_details) DULU, baru digabung ke bahan,
    // supaya daftar bahan style terakhir tidak terpotong.
    const result = await request.query<PriceHistoryRow>(`
        WITH top_details AS (
          SELECT TOP 500 d.id
          FROM garment.order_details d
          JOIN garment.orders o ON o.id = d.order_id
          JOIN garment.items i ON i.id = d.item_id
          JOIN garment.buyers b ON b.id = o.buyer_id
          ${whereSql}
          ORDER BY o.order_date DESC, o.order_code DESC, i.item_code, d.color
        )
        SELECT d.id AS order_detail_id, o.id AS order_id, o.order_code,
               CONVERT(CHAR(10), o.order_date, 23) AS order_date, o.status AS order_status,
               o.scheme, o.currency, b.id AS buyer_id, b.buyer_code, b.buyer_name,
               i.id AS item_id, i.buyer_id AS item_buyer_id, i.item_code, i.item_name,
               i.buyer_style_name, i.type_code, d.color, d.unit_price, d.discount_pct,
               rm.material_name, om.material_price, om.unit AS material_unit,
               om.source AS material_source
        FROM top_details t
        JOIN garment.order_details d ON d.id = t.id
        JOIN garment.orders o ON o.id = d.order_id
        JOIN garment.items i ON i.id = d.item_id
        JOIN garment.buyers b ON b.id = o.buyer_id
        LEFT JOIN garment.order_materials om ON om.order_detail_id = d.id
        LEFT JOIN garment.raw_materials rm ON rm.id = om.material_id
        ORDER BY o.order_date DESC, o.order_code DESC, i.item_code, d.color, rm.material_name`);
    return result.recordset;
  }

  async findAll(): Promise<PriceHistoryRow[]> {
    return [];
  }

  async findById(): Promise<PriceHistoryRow | null> {
    return null;
  }
}
