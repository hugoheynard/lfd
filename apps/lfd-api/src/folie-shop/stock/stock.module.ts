import { Module } from "@nestjs/common";

import { FolieShopCatalogueModule } from "../catalogue/catalogue.module.js";
import { AVAILABILITY_CONTROLLERS, AVAILABILITY_PROVIDERS } from "./availability.providers.js";
import { ActiveWarehousesReader } from "./channels/active-warehouses.reader.js";
import { IncomingStockReader } from "./channels/incoming-stock.reader.js";
import { ReceivedQuantitiesReader } from "./channels/received-quantities.reader.js";
import { StockOnHandReader } from "./channels/stock-on-hand.reader.js";
import { DeparturePlacesReader } from "./channels/departure-places.reader.js";
import { StockRevaluationDesk } from "./channels/stock-revaluation.desk.js";
import { SupplierReturnReferences } from "./channels/supplier-return-references.js";
import { SupplierReturnDesk } from "./channels/supplier-return.desk.js";
import { COUNT_CONTROLLERS, COUNT_PROVIDERS } from "./count.providers.js";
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
import { AddStockBinHandler } from "./location/application/add-stock-bin.js";
import { ArchiveStockBinHandler } from "./location/application/archive-stock-bin.js";
import { ArchiveStockLocationHandler } from "./location/application/archive-stock-location.js";
import { GetStockLocationHandler } from "./location/application/get-stock-location.js";
import { ListStockLocationsHandler } from "./location/application/list-stock-locations.js";
import { OpenOnlineLocationHandler } from "./location/application/open-online-location.js";
import { OpenPhysicalLocationHandler } from "./location/application/open-physical-location.js";
import { OpenQuarantineHandler } from "./location/application/open-quarantine.js";
import { OpenTransitHandler } from "./location/application/open-transit.js";
import { LocationOccupancy } from "./location/domain/ports/location-occupancy.js";
import { LocationUniqueness } from "./location/domain/ports/location-uniqueness.js";
import { StockLocationReader } from "./location/domain/ports/stock-location.reader.js";
import { StockLocationRepository } from "./location/domain/ports/stock-location.repository.js";
import { AdminStockLocationsController } from "./location/http/admin-stock-locations.controller.js";
import { PrismaActiveWarehousesReader } from "./location/infrastructure/prisma-active-warehouses.reader.js";
import { PrismaLocationOccupancy } from "./location/infrastructure/prisma-location-occupancy.js";
import { PrismaLocationUniqueness } from "./location/infrastructure/prisma-location-uniqueness.js";
import { PrismaStockLocationReader } from "./location/infrastructure/prisma-stock-location.reader.js";
import { PrismaStockLocationRepository } from "./location/infrastructure/prisma-stock-location.repository.js";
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
import { SHOP_SALES_CONTROLLERS, SHOP_SALES_PROVIDERS } from "./shop-sales.providers.js";
import { SUPPLIER_RETURN_PROVIDERS } from "./supplier-return.providers.js";
import { TRANSFER_CONTROLLERS, TRANSFER_PROVIDERS } from "./transfer.providers.js";

/**
 * **Le stock de la Folie Shop** — emplacements et adresses, registre des
 * mouvements, soldes et valeur, réceptions, transferts, allocations,
 * inventaires, pertes, ventes de boutique saisies
 * (`documentation/folie-shop/plan-stock.md`, § 2, § 5, § 8 et § 9).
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
    AdminStockLocationsController,
    AdminStockChecksController,
    AdminStockValueChecksController,
    StockReservationSweepController,
    ...RECEIPT_CONTROLLERS,
    ...TRANSFER_CONTROLLERS,
    ...AVAILABILITY_CONTROLLERS,
    ...COUNT_CONTROLLERS,
    ...SHOP_SALES_CONTROLLERS,
  ],
  providers: [
    { provide: StockLocationRepository, useClass: PrismaStockLocationRepository },
    { provide: StockLocationReader, useClass: PrismaStockLocationReader },
    { provide: LocationOccupancy, useClass: PrismaLocationOccupancy },
    { provide: LocationUniqueness, useClass: PrismaLocationUniqueness },
    OpenPhysicalLocationHandler,
    OpenOnlineLocationHandler,
    OpenQuarantineHandler,
    OpenTransitHandler,
    AddStockBinHandler,
    ArchiveStockBinHandler,
    ArchiveStockLocationHandler,
    ListStockLocationsHandler,
    GetStockLocationHandler,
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
    { provide: ActiveWarehousesReader, useClass: PrismaActiveWarehousesReader },
    ...RECEIPT_PROVIDERS,
    ...REVALUATION_PROVIDERS,
    ...SUPPLIER_RETURN_PROVIDERS,
    ...TRANSFER_PROVIDERS,
    ...AVAILABILITY_PROVIDERS,
    ...COUNT_PROVIDERS,
    ...SHOP_SALES_PROVIDERS,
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
  ],
})
export class FolieShopStockModule {}
