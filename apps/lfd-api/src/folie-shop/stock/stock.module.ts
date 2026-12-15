import { Module } from "@nestjs/common";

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
import { PrismaLocationOccupancy } from "./location/infrastructure/prisma-location-occupancy.js";
import { PrismaLocationUniqueness } from "./location/infrastructure/prisma-location-uniqueness.js";
import { PrismaStockLocationReader } from "./location/infrastructure/prisma-stock-location.reader.js";
import { PrismaStockLocationRepository } from "./location/infrastructure/prisma-stock-location.repository.js";

/**
 * **Le stock de la Folie Shop** — emplacements et adresses, registre des
 * mouvements, soldes et valeur (`documentation/folie-shop/plan-stock.md`,
 * § 2, § 5 et § 9).
 *
 * Rien n'en sort encore : l'écriture au stock (`PostStockMovementsCommand`)
 * passe par le bus, et les lectures publiées (§ 11) viendront avec les
 * gestes qui les servent.
 */
@Module({
  controllers: [
    AdminStockLocationsController,
    AdminStockChecksController,
    AdminStockValueChecksController,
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
  ],
})
export class FolieShopStockModule {}
