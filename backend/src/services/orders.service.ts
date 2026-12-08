import { ACTION_TYPE, ORDER_STATUS } from "../constants";
import {
  MSG,
  confirmationUnavailable,
  createOrderError,
  notFound,
} from "../errors/order.errors";
import { OrderRepository } from "../repositories/orders.repository";
import type {
  CreateOrderInput,
  ListOrdersQuery,
} from "../schemas/orders.schema";
import type { Actor } from "../utils/order-actor";
import type { RequestMeta } from "../utils/request-meta";
import { AppError } from "../utils/errors";
import { BaseService } from "./base.service";

export class OrderService extends BaseService {
  private readonly repo = new OrderRepository();

  // FSD 2.4 Input Order: semua validasi bisnis dan penomoran ada di sp_create_order
  async create(input: CreateOrderInput, actor: Actor, meta: RequestMeta) {
    if (input.styles.length === 0)
      throw new AppError(422, "ERR-ORD-01", MSG.NO_STYLE);

    const { confirmed: _confirmed, ...payload } = input;

    return this.runInTransaction(async (tx) => {
      const out = await this.repo.create(
        tx,
        actor.employee_id,
        JSON.stringify(payload),
      );
      if (out.result !== "SUCCESS" || !out.order_id)
        throw createOrderError(out.result);

      await this.recordActivity(tx, {
        user_id: actor.user_id,
        username: actor.username,
        action_type: ACTION_TYPE.TAMBAH,
        resource_type: "garment.orders",
        resource_id: out.order_id,
        new_values: {
          order_code: out.order_code,
          buyer_id: input.buyer_id,
          level_code: input.level_code,
          style_count: input.styles.length,
        },
        ...meta,
      });
      return { id: out.order_id, order_code: out.order_code };
    });
  }

  async list(query: ListOrdersQuery, roleCode: string) {
    const [rows, total] = await Promise.all([
      this.repo.findAll(query),
      this.repo.count(query),
    ]);
    return {
      rows: this.maskPriceFields(rows, roleCode),
      meta: {
        current_page: query.page,
        per_page: query.per_page,
        total,
        last_page: Math.max(1, Math.ceil(total / query.per_page)),
      },
    };
  }

  async getById(id: string, roleCode: string) {
    const header = await this.repo.findById(id);
    if (!header) throw notFound();

    const [{ details, sizes }, history] = await Promise.all([
      this.repo.findDetails(id),
      this.repo.findHistory(id),
    ]);

    const data = {
      ...header,
      details: details.map((d) => ({
        ...d,
        sizes: sizes
          .filter((s) => s.order_detail_id === d.id)
          .map(({ size, qty, cancelled_qty }) => ({
            size,
            qty,
            cancelled_qty,
          })),
      })),
      status_history: history,
    };
    return this.maskPriceFields(data, roleCode);
  }

  // KONTRAK 14.5 dan 15.7: data dokumen Konfirmasi Order. Hanya MARKETING dan PIMPINAN (diatur di route),
  // jadi harga tidak perlu disembunyikan.
  async getConfirmation(id: string) {
    const header = await this.repo.findById(id);
    if (!header) throw notFound();
    const allowed: string[] = [
      ORDER_STATUS.DISETUJUI,
      ORDER_STATUS.DALAM_PRODUKSI,
      ORDER_STATUS.SELESAI,
    ];
    if (!allowed.includes(header.status)) throw confirmationUnavailable();

    const [info, { details, sizes }, history] = await Promise.all([
      this.repo.findConfirmationInfo(id),
      this.repo.findDetails(id),
      this.repo.findHistory(id),
    ]);
    if (!info) throw notFound();

    const styles = details
      .map((d) => {
      const rows = sizes
        .filter((z) => z.order_detail_id === d.id)
        .map((z) => ({ size: z.size, qty: z.qty - z.cancelled_qty }))
        .filter((z) => z.qty > 0);
      const qty = rows.reduce((sum, z) => sum + z.qty, 0);
      const subtotal =
        qty * Number(d.unit_price) * (1 - Number(d.discount_pct) / 100);
      return {
        item_code: d.item_code,
        item_name: d.buyer_style_name ?? d.item_name,
        color: d.color,
        sizes: rows,
        qty,
        unit_price: Number(d.unit_price),
        discount_pct: Number(d.discount_pct),
        subtotal: Math.round(subtotal * 100) / 100,
      };
      })
      // Style yang seluruh qty-nya sudah dibatalkan tidak ikut di dokumen
      .filter((s) => s.qty > 0);

    // Total dihitung dari baris yang tampil, supaya selalu sama dengan jumlah subtotal di dokumen
    const totalValue =
      Math.round(styles.reduce((sum, s) => sum + s.subtotal, 0) * 100) / 100;

    const approval = history.find((h) => h.status === ORDER_STATUS.DISETUJUI);

    return {
      order_id: header.order_id,
      order_code: header.order_code,
      order_date: header.order_date,
      deadline: header.deadline,
      status: header.status,
      buyer_po_no: header.buyer_po_no,
      scheme: header.scheme,
      level_code: header.level_code,
      level_name: info.level_name,
      currency: header.currency,
      exchange_rate: Number(header.exchange_rate),
      incoterm: header.incoterm,
      destination_country: info.destination_country_name,
      destination_port: header.destination_port,
      reject_limit_pct: Number(header.reject_limit_pct),
      late_penalty: header.late_penalty,
      buyer: {
        buyer_code: header.buyer_code,
        buyer_name: header.buyer_name,
        buyer_type: info.buyer_type,
        address: info.address,
        city: info.city,
        country_code: info.country_code,
        country_name: info.country_name,
        contact_name: info.contact_name,
        phone: info.phone,
        email: info.email,
        tax_id_no: info.tax_id_no,
        payment_term_days: info.payment_term_days,
      },
      whatsapp_number: toWhatsAppNumber(info.phone, info.country_code),
      styles,
      total_qty: styles.reduce((sum, s) => sum + s.qty, 0),
      total_value: totalValue,
      created_by_name: header.handled_by_name,
      created_at: header.created_at,
      approved_by_name: approval?.changed_by_name ?? null,
      approved_at: approval?.changed_at ?? null,
    };
  }
}

// KONTRAK 15.7 aturan nomor 1-2: buang selain angka, lalu ubah ke format internasional.
// null = nomor tidak valid (tombol WhatsApp dinonaktifkan).
// - Buyer Indonesia: 0812... -> 62812..., dan 620812... (dari +62 0812...) -> 62812...
// - Buyer luar negeri: nomor wajib sudah berkode negara, jadi yang diawali 0 ditolak.
// - Panjang akhir harus 8-15 angka.
export function toWhatsAppNumber(phone: string | null, countryCode: string | null): string | null {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (countryCode === "ID") {
    if (digits.startsWith("620")) digits = `62${digits.slice(3)}`;
    else if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith("0")) {
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}
