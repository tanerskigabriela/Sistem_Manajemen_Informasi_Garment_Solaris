import { Router } from "express";
import { ROLE } from "../constants";
import {
  createBuyer,
  getBuyer,
  listBuyers,
  updateBuyer,
} from "../controllers/buyers.controller";
import {
  listCountries,
  listItems,
  listOrderLevels,
  listProductTypes,
} from "../controllers/master-data.controller";
import {
  approveOrder,
  cancelOrder,
  getCancellationPreview,
  rejectOrder,
  withdrawOrder,
} from "../controllers/order-status.controller";
import {
  createOrder,
  getOrder,
  getOrderConfirmation,
  listOrders,
} from "../controllers/orders.controller";
import { searchPriceHistory } from "../controllers/price-history.controller";
import {
  createShipment,
  getDashboard,
  getDashboardStyles,
  getDeliveryNote,
  getReadyToShip,
  getShipmentHistory,
  listExpeditions,
  listShipments,
} from "../controllers/shipments.controller";
import {
  createShipmentSchema,
  dashboardQuery,
  listExpeditionsQuery,
  listShipmentsQuery,
  shipmentHistoryQuery,
} from "../schemas/shipments.schema";
import { getProductionReport } from "../controllers/reports.controller";
import { productionReportQuery } from "../schemas/reports.schema";
import { authenticate } from "../middlewares/authenticate";
import { authorize } from "../middlewares/authorize";
import { validate } from "../middlewares/validate";
import {
  createBuyerSchema,
  idParams,
  listBuyersQuery,
  updateBuyerSchema,
} from "../schemas/buyers.schema";
import {
  cancelOrderSchema,
  createOrderSchema,
  listItemsQuery,
  listOrdersQuery,
  priceHistoryQuery,
  reasonSchema,
} from "../schemas/orders.schema";

// Router modul B. Urutan tiap route: authenticate -> authorize(...) -> validate -> controller.
// Role mengikuti KONTRAK v1 Bagian 13 dan KONTRAK v2 Bagian 14.3.
const { MARKETING, PIMPINAN, PPIC, SPV, QC } = ROLE;
const router = Router();

// Dropdown. /countries juga dipakai form supplier milik C (PPIC).
router.get(
  "/countries",
  authenticate,
  authorize(MARKETING, PPIC),
  listCountries,
);
router.get(
  "/product-types",
  authenticate,
  authorize(MARKETING),
  listProductTypes,
);
router.get(
  "/order-levels",
  authenticate,
  authorize(MARKETING),
  listOrderLevels,
);
router.get(
  "/items",
  authenticate,
  authorize(MARKETING),
  validate({ query: listItemsQuery }),
  listItems,
);

// Riwayat harga (FSD 2.5, SCR-07)
router.get(
  "/price-history",
  authenticate,
  authorize(MARKETING, PIMPINAN),
  validate({ query: priceHistoryQuery }),
  searchPriceHistory,
);

// Buyer (FSD 2.3)
router.get(
  "/buyers",
  authenticate,
  authorize(MARKETING, PIMPINAN),
  validate({ query: listBuyersQuery }),
  listBuyers,
);
router.get(
  "/buyers/:id",
  authenticate,
  authorize(MARKETING, PIMPINAN),
  validate({ params: idParams }),
  getBuyer,
);
router.post(
  "/buyers",
  authenticate,
  authorize(MARKETING),
  validate(createBuyerSchema),
  createBuyer,
);
router.patch(
  "/buyers/:id",
  authenticate,
  authorize(MARKETING),
  validate({ params: idParams, body: updateBuyerSchema }),
  updateBuyer,
);

// Order (FSD 2.4, 2.5)
router.post(
  "/orders",
  authenticate,
  authorize(MARKETING),
  validate(createOrderSchema),
  createOrder,
);
router.get(
  "/orders",
  authenticate,
  authorize(MARKETING, PIMPINAN, PPIC, SPV, QC),
  validate({ query: listOrdersQuery }),
  listOrders,
);
router.get(
  "/orders/:id",
  authenticate,
  authorize(MARKETING, PIMPINAN, PPIC, SPV, QC),
  validate({ params: idParams }),
  getOrder,
);

// Konfirmasi Order untuk dikirim ke WhatsApp buyer (KONTRAK 14.5, 15.7, SCR-27)
router.get(
  "/orders/:id/confirmation",
  authenticate,
  authorize(MARKETING, PIMPINAN),
  validate({ params: idParams }),
  getOrderConfirmation,
);

// Status order (FSD 2.6, 2.7, 2.25)
router.post(
  "/orders/:id/approve",
  authenticate,
  authorize(PIMPINAN),
  validate({ params: idParams }),
  approveOrder,
);
router.post(
  "/orders/:id/reject",
  authenticate,
  authorize(PIMPINAN),
  validate({ params: idParams, body: reasonSchema }),
  rejectOrder,
);
router.post(
  "/orders/:id/withdraw",
  authenticate,
  authorize(MARKETING),
  validate({ params: idParams, body: reasonSchema }),
  withdrawOrder,
);
router.get(
  "/orders/:id/cancellation-preview",
  authenticate,
  authorize(PIMPINAN),
  validate({ params: idParams }),
  getCancellationPreview,
);
router.post(
  "/orders/:id/cancel",
  authenticate,
  authorize(PIMPINAN),
  validate({ params: idParams, body: cancelOrderSchema }),
  cancelOrder,
);

// Pengiriman (FSD 2.15) dan Dashboard (FSD 2.14)
router.get(
  "/expeditions",
  authenticate,
  authorize(PPIC),
  validate({ query: listExpeditionsQuery }),
  listExpeditions,
);
router.get(
  "/orders/:id/ready-to-ship",
  authenticate,
  authorize(PPIC),
  validate({ params: idParams }),
  getReadyToShip,
);
router.post(
  "/shipments",
  authenticate,
  authorize(PPIC),
  validate(createShipmentSchema),
  createShipment,
);
router.get(
  "/shipments",
  authenticate,
  authorize(PPIC, PIMPINAN),
  validate({ query: listShipmentsQuery }),
  listShipments,
);
// Riwayat pengiriman per order / per buyer (FSD 2.16, SCR-18)
router.get(
  "/shipments/history",
  authenticate,
  authorize(PPIC, PIMPINAN),
  validate({ query: shipmentHistoryQuery }),
  getShipmentHistory,
);
router.get(
  "/shipments/:id/delivery-note",
  authenticate,
  authorize(PPIC, PIMPINAN), // PIMPINAN: cetak ulang dari SCR-18 (FSD 2.16 AF-2)
  validate({ params: idParams }),
  getDeliveryNote,
);
router.get(
  "/dashboard",
  authenticate,
  authorize(PIMPINAN),
  validate({ query: dashboardQuery }),
  getDashboard,
);
router.get(
  "/dashboard/orders/:id/styles",
  authenticate,
  authorize(PIMPINAN),
  validate({ params: idParams }),
  getDashboardStyles,
);

// Rekap produksi harian/mingguan/bulanan (FSD 2.14 AF-2, SCR-15)
router.get(
  "/reports/production",
  authenticate,
  authorize(PIMPINAN, PPIC),
  validate({ query: productionReportQuery }),
  getProductionReport,
);

export default router;
