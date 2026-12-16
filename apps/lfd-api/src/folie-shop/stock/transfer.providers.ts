import type { Provider, Type } from "@nestjs/common";

import { CancelTransferHandler } from "./transfer/application/cancel-transfer.js";
import { ChangeTransferArrivalHandler } from "./transfer/application/change-transfer-arrival.js";
import { CloseTransferArrivalHandler } from "./transfer/application/close-transfer-arrival.js";
import { CorrectTransferCountHandler } from "./transfer/application/correct-transfer-count.js";
import { DismissTransferScanHandler } from "./transfer/application/dismiss-transfer-scan.js";
import { DraftTransferHandler } from "./transfer/application/draft-transfer.js";
import { GetPickingListHandler } from "./transfer/application/get-picking-list.js";
import { GetTransferHandler } from "./transfer/application/get-transfer.js";
import { LateTransferNotices } from "./transfer/application/late-transfer-notices.js";
import { ListTransfersHandler } from "./transfer/application/list-transfers.js";
import { PrepareTransferHandler } from "./transfer/application/prepare-transfer.js";
import { ReceiveTransferHandler } from "./transfer/application/receive-transfer.js";
import { RecordTransferScansHandler } from "./transfer/application/record-transfer-scans.js";
import { RemoveTransferLineHandler } from "./transfer/application/remove-transfer-line.js";
import { ReopenTransferHandler } from "./transfer/application/reopen-transfer.js";
import { SetTransferLineHandler } from "./transfer/application/set-transfer-line.js";
import { SetTransferPicksHandler } from "./transfer/application/set-transfer-picks.js";
import { ShipTransferHandler } from "./transfer/application/ship-transfer.js";
import { TransferDrafter } from "./transfer/application/transfer-drafter.js";
import { LateTransfersSweep } from "./channels/late-transfers.sweep.js";
import { LateTransfers } from "./transfer/domain/ports/late-transfers.js";
import { PendingPicksReader } from "./transfer/domain/ports/pending-picks.reader.js";
import { TransferNumbering } from "./transfer/domain/ports/transfer-numbering.js";
import { TransferReservations } from "./transfer/domain/ports/transfer-reservations.js";
import { TransferScanLog } from "./transfer/domain/ports/transfer-scan-log.js";
import { TransferReader } from "./transfer/domain/ports/transfer.reader.js";
import { TransferRepository } from "./transfer/domain/ports/transfer.repository.js";
import { TransitPlace } from "./transfer/domain/ports/transit-place.js";
import { AdminStockTransferCountsController } from "./transfer/http/admin-stock-transfer-counts.controller.js";
import { AdminStockTransfersController } from "./transfer/http/admin-stock-transfers.controller.js";
import { BusTransferReservations } from "./transfer/infrastructure/bus-transfer-reservations.js";
import { PrismaLateTransfers } from "./transfer/infrastructure/prisma-late-transfers.js";
import { PrismaPendingPicksReader } from "./transfer/infrastructure/prisma-pending-picks.reader.js";
import { PrismaTransferNumbering } from "./transfer/infrastructure/prisma-transfer-numbering.js";
import { PrismaTransferScanLog } from "./transfer/infrastructure/prisma-transfer-scan-log.js";
import { PrismaTransferReader } from "./transfer/infrastructure/prisma-transfer.reader.js";
import { PrismaTransferRepository } from "./transfer/infrastructure/prisma-transfer.repository.js";
import { PrismaTransitPlace } from "./transfer/infrastructure/prisma-transit-place.js";

export const TRANSFER_CONTROLLERS: readonly Type[] = [
  AdminStockTransfersController,
  AdminStockTransferCountsController,
];

/**
 * **Les transferts, câblés** (`documentation/folie-shop/plan-stock.md`, § 5.7). À
 * part du module, comme les réceptions.
 */
export const TRANSFER_PROVIDERS: readonly Provider[] = [
  { provide: TransferRepository, useClass: PrismaTransferRepository },
  { provide: TransferReader, useClass: PrismaTransferReader },
  { provide: TransferNumbering, useClass: PrismaTransferNumbering },
  { provide: TransferScanLog, useClass: PrismaTransferScanLog },
  { provide: TransferReservations, useClass: BusTransferReservations },
  { provide: TransitPlace, useClass: PrismaTransitPlace },
  { provide: PendingPicksReader, useClass: PrismaPendingPicksReader },
  { provide: LateTransfers, useClass: PrismaLateTransfers },
  { provide: LateTransfersSweep, useClass: LateTransferNotices },
  TransferDrafter,
  DraftTransferHandler,
  SetTransferLineHandler,
  RemoveTransferLineHandler,
  ChangeTransferArrivalHandler,
  PrepareTransferHandler,
  ReopenTransferHandler,
  CancelTransferHandler,
  SetTransferPicksHandler,
  RecordTransferScansHandler,
  DismissTransferScanHandler,
  ShipTransferHandler,
  CorrectTransferCountHandler,
  ReceiveTransferHandler,
  CloseTransferArrivalHandler,
  ListTransfersHandler,
  GetTransferHandler,
  GetPickingListHandler,
];
