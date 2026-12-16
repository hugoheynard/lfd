import type { Provider, Type } from "@nestjs/common";

import { AvailableStockReader } from "./channels/available-stock.reader.js";
import { OnlineSaleDesk } from "./channels/online-sale.desk.js";
import { PreorderDesk } from "./channels/preorder.desk.js";
import { CustomerReturnIntake } from "./customer-return/application/customer-return-intake.js";
import { GetCustomerReturnValueHandler } from "./customer-return/application/get-customer-return-value.js";
import { GetCustomerReturnHandler } from "./customer-return/application/get-customer-return.js";
import { ListCustomerReturnsHandler } from "./customer-return/application/list-customer-returns.js";
import { RecordCustomerReturnHandler } from "./customer-return/application/record-customer-return.js";
import { CustomerReturnReader } from "./customer-return/domain/ports/customer-return.reader.js";
import { CustomerReturnRepository } from "./customer-return/domain/ports/customer-return.repository.js";
import { AdminCustomerReturnValuesController } from "./customer-return/http/admin-customer-return-values.controller.js";
import { AdminCustomerReturnsController } from "./customer-return/http/admin-customer-returns.controller.js";
import {
  PrismaCustomerReturnReader,
  PrismaCustomerReturnRepository,
} from "./customer-return/infrastructure/prisma-customer-returns.js";
import { ConfigureWebSourceHandler } from "./fulfillment/application/configure-web-source.js";
import { ListWebSourcesHandler } from "./fulfillment/application/list-web-sources.js";
import { OfferedStock } from "./fulfillment/application/offered-stock.js";
import { OrderLineRerouting } from "./fulfillment/application/order-line-rerouting.js";
import { SellingSourcesReader } from "./fulfillment/domain/ports/selling-sources.reader.js";
import { WebSourceRepository } from "./fulfillment/domain/ports/web-source.repository.js";
import { AdminWebSourcesController } from "./fulfillment/http/admin-web-sources.controller.js";
import { PrismaSellingSourcesReader } from "./fulfillment/infrastructure/prisma-selling-sources.reader.js";
import { PrismaWebSourceRepository } from "./fulfillment/infrastructure/prisma-web-source.repository.js";
import { BusOnlineSaleDesk } from "./online-sale/application/bus-online-sale-desk.js";
import { OrderLinePromises } from "./online-sale/application/order-line-promises.js";
import { ReleaseOrderLinesHandler } from "./online-sale/application/release-order-lines.js";
import { ReserveOrderLinesHandler } from "./online-sale/application/reserve-order-lines.js";
import { SellOrderLineHandler } from "./online-sale/application/sell-order-line.js";
import { OrderLineReservations } from "./online-sale/domain/ports/order-line-reservations.js";
import { OrderLineSaleRepository } from "./online-sale/domain/ports/order-line-sale.repository.js";
import { BusOrderLineReservations } from "./online-sale/infrastructure/bus-order-line-reservations.js";
import { PrismaOrderLineSaleRepository } from "./online-sale/infrastructure/prisma-order-line-sale.repository.js";
import { BusPreorderDesk } from "./preorder/application/bus-preorder-desk.js";
import { ClosePreorderQuotaHandler } from "./preorder/application/close-preorder-quota.js";
import { ListPreorderQuotasHandler } from "./preorder/application/list-preorder-quotas.js";
import { OverpromisedPreorders } from "./preorder/application/overpromised-preorders.js";
import { PlacePreorderHandler } from "./preorder/application/place-preorder.js";
import { PreorderReceiptAllocation } from "./preorder/application/preorder-receipt-allocation.js";
import { PreorderReleases } from "./preorder/application/preorder-releases.js";
import { ReviewPreordersOnLineReduced } from "./preorder/application/review-preorders-on-line-reduced.js";
import { ReviewPreordersOnOrderCancelled } from "./preorder/application/review-preorders-on-order-cancelled.js";
import { ReviewPreordersOnOrderClosed } from "./preorder/application/review-preorders-on-order-closed.js";
import { ReviewPreordersOnShipmentCancelled } from "./preorder/application/review-preorders-on-shipment-cancelled.js";
import { ReviewPreordersOnShipmentLost } from "./preorder/application/review-preorders-on-shipment-lost.js";
import { ReviewPreordersOnShipmentRerouted } from "./preorder/application/review-preorders-on-shipment-rerouted.js";
import { SetPreorderCapHandler } from "./preorder/application/set-preorder-cap.js";
import { SweepExpiredPreordersHandler } from "./preorder/application/sweep-expired-preorders.js";
import { PreorderBook } from "./preorder/domain/ports/preorder-book.js";
import { PreorderReader } from "./preorder/domain/ports/preorder.reader.js";
import { AdminPreorderQuotasController } from "./preorder/http/admin-preorder-quotas.controller.js";
import { PrismaPreorderBook } from "./preorder/infrastructure/prisma-preorder-book.js";
import { PrismaPreorderReader } from "./preorder/infrastructure/prisma-preorder.reader.js";
import { ReceiptAllocationPolicy } from "./receipt/domain/ports/receipt-allocation.policy.js";
import { StockAnnouncer } from "./shared/application/stock-announcer.js";

export const ONLINE_SALE_CONTROLLERS: readonly Type[] = [
  AdminWebSourcesController,
  AdminPreorderQuotasController,
  AdminCustomerReturnsController,
  AdminCustomerReturnValuesController,
];

/** Ce que le stock publie pour la boutique en ligne, qui n'existe pas encore (§ 12 bis). */
export const ONLINE_SALE_DOORS = [AvailableStockReader, OnlineSaleDesk, PreorderDesk] as const;

/**
 * **Ce que le stock tient pour la vente en ligne, câblé**
 * (`documentation/folie-shop/plan-stock.md`, § 7) : les sources d'une commande,
 * la réservation et la vente d'une ligne, les précommandes et leur service à la
 * réception, les retours clients.
 */
export const ONLINE_SALE_PROVIDERS: readonly Provider[] = [
  StockAnnouncer,
  { provide: WebSourceRepository, useClass: PrismaWebSourceRepository },
  { provide: SellingSourcesReader, useClass: PrismaSellingSourcesReader },
  { provide: AvailableStockReader, useClass: OfferedStock },
  OrderLineRerouting,
  ConfigureWebSourceHandler,
  ListWebSourcesHandler,
  { provide: OrderLineSaleRepository, useClass: PrismaOrderLineSaleRepository },
  { provide: OrderLineReservations, useClass: BusOrderLineReservations },
  { provide: OnlineSaleDesk, useClass: BusOnlineSaleDesk },
  OrderLinePromises,
  ReserveOrderLinesHandler,
  ReleaseOrderLinesHandler,
  SellOrderLineHandler,
  { provide: PreorderBook, useClass: PrismaPreorderBook },
  { provide: PreorderReader, useClass: PrismaPreorderReader },
  { provide: PreorderDesk, useClass: BusPreorderDesk },
  { provide: ReceiptAllocationPolicy, useClass: PreorderReceiptAllocation },
  PreorderReleases,
  OverpromisedPreorders,
  SetPreorderCapHandler,
  ClosePreorderQuotaHandler,
  ListPreorderQuotasHandler,
  PlacePreorderHandler,
  SweepExpiredPreordersHandler,
  ReviewPreordersOnLineReduced,
  ReviewPreordersOnOrderClosed,
  ReviewPreordersOnOrderCancelled,
  ReviewPreordersOnShipmentLost,
  ReviewPreordersOnShipmentCancelled,
  ReviewPreordersOnShipmentRerouted,
  { provide: CustomerReturnRepository, useClass: PrismaCustomerReturnRepository },
  { provide: CustomerReturnReader, useClass: PrismaCustomerReturnReader },
  CustomerReturnIntake,
  RecordCustomerReturnHandler,
  ListCustomerReturnsHandler,
  GetCustomerReturnHandler,
  GetCustomerReturnValueHandler,
];
