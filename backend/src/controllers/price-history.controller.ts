import type { NextFunction, Request, Response } from "express";
import type { PriceHistoryQuery } from "../schemas/orders.schema";
import { PriceHistoryService } from "../services/price-history.service";
import { sendSuccess } from "../utils/response";

const service = new PriceHistoryService();

// FSD 2.5 Cari Riwayat Harga. Hasil kosong bukan error: data [] dan FE menampilkan pesan informasi.
export async function searchPriceHistory(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(
      res,
      await service.search(req.query as unknown as PriceHistoryQuery),
    );
  } catch (error) {
    next(error);
  }
}
