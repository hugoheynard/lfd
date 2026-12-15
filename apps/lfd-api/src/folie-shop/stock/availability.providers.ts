import type { Provider, Type } from "@nestjs/common";

import { MoveAllocationHandler } from "./allocation/application/move-allocation.js";
import { ProposeAllocationHandler } from "./allocation/application/propose-allocation.js";
import { AdminStockAllocationsController } from "./allocation/http/admin-stock-allocations.controller.js";
import { AssembledIncomingStock } from "./availability/application/assembled-incoming-stock.js";
import { GetItemStockHandler } from "./availability/application/get-item-stock.js";
import { GetLocationStockHandler } from "./availability/application/get-location-stock.js";
import { ListIncomingStockHandler } from "./availability/application/list-incoming-stock.js";
import { ListStockOnHandHandler } from "./availability/application/list-stock-on-hand.js";
import { BinStockReader } from "./availability/domain/ports/bin-stock.reader.js";
import { LocationStockReader } from "./availability/domain/ports/location-stock.reader.js";
import { TransfersInTransit } from "./availability/domain/ports/transfers-in-transit.js";
import { AdminStockAvailabilityController } from "./availability/http/admin-stock-availability.controller.js";
import { PrismaBinStockReader } from "./availability/infrastructure/prisma-bin-stock.reader.js";
import {
  PrismaLocationStockReader,
  PrismaStockOnHandReader,
} from "./availability/infrastructure/prisma-stock-on-hand.reader.js";
import { PrismaTransfersInTransit } from "./availability/infrastructure/prisma-transfers-in-transit.js";
import { MoveBetweenBinsHandler } from "./bin-move/application/move-between-bins.js";
import { AdminStockBinMovesController } from "./bin-move/http/admin-stock-bin-moves.controller.js";
import { IncomingStockReader } from "./channels/incoming-stock.reader.js";
import { StockOnHandReader } from "./channels/stock-on-hand.reader.js";

export const AVAILABILITY_CONTROLLERS: readonly Type[] = [
  AdminStockAvailabilityController,
  AdminStockAllocationsController,
  AdminStockBinMovesController,
];

/**
 * **Ce qu'on a, et les gestes immédiats, câblés** (`documentation/folie-shop/plan-stock.md`,
 * § 5.1–5.5) : les lectures publiées, l'allocation, le rangement. `IncomingSupplyReader`
 * n'est pas ici : `folie-shop/purchase-receipt-feed.module.ts` le relie.
 */
export const AVAILABILITY_PROVIDERS: readonly Provider[] = [
  { provide: BinStockReader, useClass: PrismaBinStockReader },
  { provide: LocationStockReader, useClass: PrismaLocationStockReader },
  { provide: TransfersInTransit, useClass: PrismaTransfersInTransit },
  { provide: StockOnHandReader, useClass: PrismaStockOnHandReader },
  { provide: IncomingStockReader, useClass: AssembledIncomingStock },
  ListStockOnHandHandler,
  ListIncomingStockHandler,
  GetItemStockHandler,
  GetLocationStockHandler,
  MoveAllocationHandler,
  ProposeAllocationHandler,
  MoveBetweenBinsHandler,
];
