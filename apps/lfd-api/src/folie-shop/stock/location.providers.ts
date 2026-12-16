import type { Provider, Type } from "@nestjs/common";

import { ActiveWarehousesReader } from "./channels/active-warehouses.reader.js";
import { AddStockBinHandler } from "./location/application/add-stock-bin.js";
import { ArchiveStockBinHandler } from "./location/application/archive-stock-bin.js";
import { ArchiveStockLocationHandler } from "./location/application/archive-stock-location.js";
import { GetStockLocationHandler } from "./location/application/get-stock-location.js";
import { ListStockLocationsHandler } from "./location/application/list-stock-locations.js";
import { OpenOnlineLocationHandler } from "./location/application/open-online-location.js";
import { OpenPhysicalLocationHandler } from "./location/application/open-physical-location.js";
import { OpenQuarantineHandler } from "./location/application/open-quarantine.js";
import { OpenTransitHandler } from "./location/application/open-transit.js";
import { RenameStockLocationHandler } from "./location/application/rename-stock-location.js";
import { ReopenStockBinHandler } from "./location/application/reopen-stock-bin.js";
import { ReopenStockLocationHandler } from "./location/application/reopen-stock-location.js";
import { LocationNameHolders } from "./location/domain/ports/location-name-holders.js";
import { LocationOccupancy } from "./location/domain/ports/location-occupancy.js";
import { LocationUniqueness } from "./location/domain/ports/location-uniqueness.js";
import { StockLocationReader } from "./location/domain/ports/stock-location.reader.js";
import { StockLocationRepository } from "./location/domain/ports/stock-location.repository.js";
import { AdminStockLocationsController } from "./location/http/admin-stock-locations.controller.js";
import { PrismaActiveWarehousesReader } from "./location/infrastructure/prisma-active-warehouses.reader.js";
import { PrismaLocationNameHolders } from "./location/infrastructure/prisma-location-name-holders.js";
import { PrismaLocationOccupancy } from "./location/infrastructure/prisma-location-occupancy.js";
import { PrismaLocationUniqueness } from "./location/infrastructure/prisma-location-uniqueness.js";
import { PrismaStockLocationReader } from "./location/infrastructure/prisma-stock-location.reader.js";
import { PrismaStockLocationRepository } from "./location/infrastructure/prisma-stock-location.repository.js";

export const LOCATION_CONTROLLERS: readonly Type[] = [AdminStockLocationsController];

/** **Les emplacements et leurs adresses, câblés** (`documentation/folie-shop/plan-stock.md`, § 5.1–5.2). */
export const LOCATION_PROVIDERS: readonly Provider[] = [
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
  { provide: LocationNameHolders, useClass: PrismaLocationNameHolders },
  { provide: ActiveWarehousesReader, useClass: PrismaActiveWarehousesReader },
  RenameStockLocationHandler,
  ReopenStockLocationHandler,
  ReopenStockBinHandler,
];
