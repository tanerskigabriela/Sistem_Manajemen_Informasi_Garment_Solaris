import {
  PriceHistoryRepository,
  type PriceHistoryRow,
} from "../repositories/price-history.repository";
import type { PriceHistoryQuery } from "../schemas/orders.schema";
import { BaseService } from "./base.service";

export interface PriceHistoryMaterial {
  material_name: string;
  material_price: number | null;
  unit: string | null;
  source: string | null;
}

// Baris dari repository digabung jadi satu baris per style order, bahan menjadi daftar.
export class PriceHistoryService extends BaseService {
  private readonly repo = new PriceHistoryRepository();

  async search(query: PriceHistoryQuery) {
    const rows = await this.repo.search(query.q);
    const byDetail = new Map<
      string,
      Omit<
        PriceHistoryRow,
        "material_name" | "material_price" | "material_unit" | "material_source"
      > & {
        materials: PriceHistoryMaterial[];
      }
    >();
    for (const r of rows) {
      const {
        material_name,
        material_price,
        material_unit,
        material_source,
        ...style
      } = r;
      const entry = byDetail.get(r.order_detail_id) ?? {
        ...style,
        materials: [],
      };
      if (material_name) {
        entry.materials.push({
          material_name,
          material_price,
          unit: material_unit,
          source: material_source,
        });
      }
      byDetail.set(r.order_detail_id, entry);
    }
    return [...byDetail.values()];
  }
}
