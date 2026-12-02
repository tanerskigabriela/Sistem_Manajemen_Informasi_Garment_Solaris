import sql from "mssql";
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

  // Cari berdasarkan kode barang, nama barang/style, atau nama/kode buyer.
  // Semua status ikut (termasuk Ditolak dan Ditarik), urut tanggal order terbaru.
  async search(keyword: string): Promise<PriceHistoryRow[]> {
    const pool = await this.getPool();
    const result = await pool
      .request()
      .input("q", sql.NVarChar(102), `%${keyword}%`).query<PriceHistoryRow>(`
        SELECT TOP 500
               d.id AS order_detail_id, o.id AS order_id, o.order_code,
               CONVERT(CHAR(10), o.order_date, 23) AS order_date, o.status AS order_status,
               o.scheme, o.currency, b.id AS buyer_id, b.buyer_code, b.buyer_name,
               i.id AS item_id, i.buyer_id AS item_buyer_id, i.item_code, i.item_name,
               i.buyer_style_name, i.type_code, d.color, d.unit_price, d.discount_pct,
               rm.material_name, om.material_price, om.unit AS material_unit,
               om.source AS material_source
        FROM garment.order_details d
        JOIN garment.orders o ON o.id = d.order_id
        JOIN garment.items i ON i.id = d.item_id
        JOIN garment.buyers b ON b.id = o.buyer_id
        LEFT JOIN garment.order_materials om ON om.order_detail_id = d.id
        LEFT JOIN garment.raw_materials rm ON rm.id = om.material_id
        WHERE i.item_code LIKE @q OR i.item_name LIKE @q OR i.buyer_style_name LIKE @q
           OR b.buyer_name LIKE @q OR b.buyer_code LIKE @q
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
