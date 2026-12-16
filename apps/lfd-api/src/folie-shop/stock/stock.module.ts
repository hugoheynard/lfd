import { Module } from "@nestjs/common";

import { FolieShopCatalogueModule } from "../catalogue/catalogue.module.js";
import { AVAILABILITY_CONTROLLERS, AVAILABILITY_PROVIDERS } from "./availability.providers.js";
import { ActiveWarehousesReader } from "./channels/active-warehouses.reader.js";
import { IncomingStockReader } from "./channels/incoming-stock.reader.js";
import { LateTransfersSweep } from "./channels/late-transfers.sweep.js";
import { ReceivedQuantitiesReader } from "./channels/received-quantities.reader.js";
import { SalesCostReader } from "./channels/sales-cost.reader.js";
import { StockValuationReader } from "./channels/stock-valuation.reader.js";
import { StockOnHandReader } from "./channels/stock-on-hand.reader.js";
import { DeparturePlacesReader } from "./channels/departure-places.reader.js";
import { StockRevaluationDesk } from "./channels/stock-revaluation.desk.js";
import { SupplierReturnReferences } from "./channels/supplier-return-references.js";
import { SupplierReturnDesk } from "./channels/supplier-return.desk.js";
import { VirtualKitsReader } from "./channels/virtual-kits.reader.js";
import { COUNT_CONTROLLERS, COUNT_PROVIDERS } from "./count.providers.js";
import { CYCLE_COUNT_CONTROLLERS, CYCLE_COUNT_PROVIDERS } from "./cycle-count.providers.js";
import { CheckStockBalancesHandler } from "./ledger/application/check-stock-balances.js";
import { CheckStockValueHandler } from "./ledger/application/check-stock-value.js";
import { PostStockMovementsHandler } from "./ledger/application/post-stock-movements.js";
import { StockBalanceChecks } from "./ledger/domain/ports/stock-balance-checks.js";
import { StockItems } from "./ledger/domain/ports/stock-items.js";
import { StockLedger } from "./ledger/domain/ports/stock-ledger.js";
import { StockValueChecks } from "./ledger/domain/ports/stock-value-checks.js";
import { StockValues } from "./ledger/domain/ports/stock-values.js";
import { AdminStockChecksController } from "./ledger/http/admin-stock-checks.controller.js";
import { AdminStockValueChecksController } from "./ledger/http/admin-stock-value-checks.controller.js";
import { PrismaStockBalanceChecks } from "./ledger/infrastructure/prisma-stock-balance-checks.js";
import { PrismaStockItems } from "./ledger/infrastructure/prisma-stock-items.js";
import { PrismaStockLedger } from "./ledger/infrastructure/prisma-stock-ledger.js";
import { PrismaStockValueChecks } from "./ledger/infrastructure/prisma-stock-value-checks.js";
import { PrismaStockValues } from "./ledger/infrastructure/prisma-stock-values.js";
import { KIT_CONTROLLERS, KIT_PROVIDERS } from "./kit.providers.js";
import { LOCATION_CONTROLLERS, LOCATION_PROVIDERS } from "./location.providers.js";
import {
  ONLINE_SALE_CONTROLLERS,
  ONLINE_SALE_DOORS,
  ONLINE_SALE_PROVIDERS,
} from "./online-sale.providers.js";
import { RECEIPT_CONTROLLERS, RECEIPT_PROVIDERS } from "./receipt.providers.js";
import { ConsumeStockReservationsHandler } from "./reservation/application/consume-stock-reservations.js";
import { PlaceStockReservationsHandler } from "./reservation/application/place-stock-reservations.js";
import { ReleaseStockReservationsHandler } from "./reservation/application/release-stock-reservations.js";
import { SweepExpiredStockReservationsHandler } from "./reservation/application/sweep-expired-stock-reservations.js";
import { DueStockReservations } from "./reservation/domain/ports/due-stock-reservations.js";
import { StockPostings } from "./reservation/domain/ports/stock-postings.js";
import { StockReservationRepository } from "./reservation/domain/ports/stock-reservation.repository.js";
import { StockReservationSweepController } from "./reservation/http/stock-reservation-sweep.controller.js";
import { BusStockPostings } from "./reservation/infrastructure/bus-stock-postings.js";
import { PrismaDueStockReservations } from "./reservation/infrastructure/prisma-due-stock-reservations.js";
import { PrismaStockReservationRepository } from "./reservation/infrastructure/prisma-stock-reservation.repository.js";
import { REVALUATION_PROVIDERS } from "./revaluation.providers.js";
import { REPLENISHMENT_CONTROLLERS, REPLENISHMENT_PROVIDERS } from "./replenishment.providers.js";
import { SALES_HISTORY_PROVIDERS, SALES_HISTORY_READINGS } from "./sales-history.providers.js";
import { SHOP_SALES_CONTROLLERS, SHOP_SALES_PROVIDERS } from "./shop-sales.providers.js";
import { SUPPLIER_RETURN_PROVIDERS } from "./supplier-return.providers.js";
import { TRANSFER_CONTROLLERS, TRANSFER_PROVIDERS } from "./transfer.providers.js";
import { VALUATION_CONTROLLERS, VALUATION_PROVIDERS } from "./valuation.providers.js";

/**
 * **Le stock de la Folie Shop** — emplacements et adresses, registre des
 * mouvements, soldes et valeur, réceptions, transferts, allocations,
 * inventaires, pertes, ventes de boutique saisies, réassort, inventaire
 * tournant, kits, et ce que la vente en ligne lui demandera : sources, ventes,
 * précommandes, retours clients (`documentation/folie-shop/plan-stock.md`, § 2,
 * § 5, § 7 à § 10).
 *
 * Il lit le catalogue (quel SKU porte ce code-barres ?) par les lectures que
 * son module exporte, et demande aux achats ce que déclare
 * `channels/purchasing/`, sans les importer. L'écriture au stock (`PostStockMovementsCommand`)
 * et les réservations (poser, consommer, relâcher — § 5.4) passent par le
 * bus. Les lectures publiées (§ 11, `channels/`) s'exportent au fil des
 * gestes qui les servent. La seule route des réservations est le balayage
 * des échues.
 *
 * L'à venir des achats (`IncomingSupplyReader`) lui vient par le même fil que
 * les ports de la réception.
 */
@Module({
  imports: [FolieShopCatalogueModule],
  controllers: [
    ...LOCATION_CONTROLLERS,
    AdminStockChecksController,
    AdminStockValueChecksController,
    StockReservationSweepController,
    ...RECEIPT_CONTROLLERS,
    ...TRANSFER_CONTROLLERS,
    ...AVAILABILITY_CONTROLLERS,
    ...COUNT_CONTROLLERS,
    ...SHOP_SALES_CONTROLLERS,
    ...VALUATION_CONTROLLERS,
    ...REPLENISHMENT_CONTROLLERS,
    ...CYCLE_COUNT_CONTROLLERS,
    ...KIT_CONTROLLERS,
    ...ONLINE_SALE_CONTROLLERS,
  ],
  providers: [
    ...LOCATION_PROVIDERS,
    { provide: StockItems, useClass: PrismaStockItems },
    { provide: StockValues, useClass: PrismaStockValues },
    { provide: StockLedger, useClass: PrismaStockLedger },
    { provide: StockBalanceChecks, useClass: PrismaStockBalanceChecks },
    { provide: StockValueChecks, useClass: PrismaStockValueChecks },
    PostStockMovementsHandler,
    CheckStockBalancesHandler,
    CheckStockValueHandler,
    { provide: StockReservationRepository, useClass: PrismaStockReservationRepository },
    { provide: DueStockReservations, useClass: PrismaDueStockReservations },
    { provide: StockPostings, useClass: BusStockPostings },
    PlaceStockReservationsHandler,
    ConsumeStockReservationsHandler,
    ReleaseStockReservationsHandler,
    SweepExpiredStockReservationsHandler,
    ...RECEIPT_PROVIDERS,
    ...REVALUATION_PROVIDERS,
    ...SUPPLIER_RETURN_PROVIDERS,
    ...TRANSFER_PROVIDERS,
    ...AVAILABILITY_PROVIDERS,
    ...COUNT_PROVIDERS,
    ...SHOP_SALES_PROVIDERS,
    ...VALUATION_PROVIDERS,
    ...REPLENISHMENT_PROVIDERS,
    ...CYCLE_COUNT_PROVIDERS,
    ...KIT_PROVIDERS,
    ...ONLINE_SALE_PROVIDERS,
    ...SALES_HISTORY_PROVIDERS,
  ],
  exports: [
    ActiveWarehousesReader,
    StockOnHandReader,
    IncomingStockReader,
    ReceivedQuantitiesReader,
    StockRevaluationDesk,
    DeparturePlacesReader,
    SupplierReturnReferences,
    SupplierReturnDesk,
    StockValuationReader,
    SalesCostReader,
    LateTransfersSweep,
    VirtualKitsReader,
    ...SALES_HISTORY_READINGS,
    ...ONLINE_SALE_DOORS,
  ],
})
export class FolieShopStockModule {}
