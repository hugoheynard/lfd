import type { Provider, Type } from "@nestjs/common";

import { GetApprovalThresholdHandler } from "./approval/application/get-approval-threshold.js";
import { ListPendingApprovalsHandler } from "./approval/application/list-pending-approvals.js";
import { SetApprovalThresholdHandler } from "./approval/application/set-approval-threshold.js";
import { ApprovalThresholdRepository } from "./approval/domain/ports/approval-threshold.repository.js";
import { AdminStockApprovalsController } from "./approval/http/admin-stock-approvals.controller.js";
import { PrismaApprovalThresholdRepository } from "./approval/infrastructure/prisma-approval-threshold.repository.js";
import { ApproveStockCountHandler } from "./count/application/approve-stock-count.js";
import { CancelStockCountHandler } from "./count/application/cancel-stock-count.js";
import { CountOpener } from "./count/application/count-opener.js";
import { CountSettlement } from "./count/application/count-settlement.js";
import { DismissCountScanHandler } from "./count/application/dismiss-count-scan.js";
import { FinishStockCountHandler } from "./count/application/finish-stock-count.js";
import { GetStockCountHandler } from "./count/application/get-stock-count.js";
import { GetStockCountValueHandler } from "./count/application/get-stock-count-value.js";
import { ListStockCountsHandler } from "./count/application/list-stock-counts.js";
import { OpenStockCountHandler } from "./count/application/open-stock-count.js";
import { RecordCountScansHandler } from "./count/application/record-count-scans.js";
import { RecountLineHandler } from "./count/application/recount-line.js";
import { SendBackStockCountHandler } from "./count/application/send-back-stock-count.js";
import { SetCountedLineHandler } from "./count/application/set-counted-line.js";
import { CountEntryLog } from "./count/domain/ports/count-entry-log.js";
import { StockCountReader } from "./count/domain/ports/stock-count.reader.js";
import { StockCountRepository } from "./count/domain/ports/stock-count.repository.js";
import { AdminStockCountValuesController } from "./count/http/admin-stock-count-values.controller.js";
import { AdminStockCountsController } from "./count/http/admin-stock-counts.controller.js";
import { PrismaCountEntryLog } from "./count/infrastructure/prisma-count-entry-log.js";
import { PrismaStockCountReader } from "./count/infrastructure/prisma-stock-count.reader.js";
import { PrismaStockCountRepository } from "./count/infrastructure/prisma-stock-count.repository.js";
import { SourceMovementsReader } from "./ledger/domain/ports/source-movements.reader.js";
import { StockValueReader } from "./ledger/domain/ports/stock-value.reader.js";
import { PrismaSourceMovementsReader } from "./ledger/infrastructure/prisma-source-movements.reader.js";
import { PrismaStockValueReader } from "./ledger/infrastructure/prisma-stock-value.reader.js";
import { StockDocumentNumbering } from "./numbering/domain/ports/stock-document-numbering.js";
import { PrismaStockDocumentNumbering } from "./numbering/infrastructure/prisma-stock-document-numbering.js";
import { ReservedStock } from "./reservation/domain/ports/reserved-stock.js";
import { PrismaReservedStock } from "./reservation/infrastructure/prisma-reserved-stock.js";
import { StockBell } from "./shared/application/stock-bell.js";
import { ShelfReader } from "./shelf/domain/ports/shelf-reader.js";
import { PrismaShelfReader } from "./shelf/infrastructure/prisma-shelf.reader.js";
import { SurplusReservations } from "./surplus/application/surplus-reservations.js";
import { ApproveWriteOffHandler } from "./write-off/application/approve-write-off.js";
import { DeclareWriteOffHandler } from "./write-off/application/declare-write-off.js";
import { GetWriteOffHandler } from "./write-off/application/get-write-off.js";
import { GetWriteOffValueHandler } from "./write-off/application/get-write-off-value.js";
import { ListWriteOffsHandler } from "./write-off/application/list-write-offs.js";
import { RejectWriteOffHandler } from "./write-off/application/reject-write-off.js";
import { FreeStock } from "./write-off/application/write-off-support.js";
import { WriteOffReader } from "./write-off/domain/ports/write-off.reader.js";
import { WriteOffRepository } from "./write-off/domain/ports/write-off.repository.js";
import { AdminStockWriteOffValuesController } from "./write-off/http/admin-stock-write-off-values.controller.js";
import { AdminStockWriteOffsController } from "./write-off/http/admin-stock-write-offs.controller.js";
import { PrismaWriteOffReader } from "./write-off/infrastructure/prisma-write-off.reader.js";
import { PrismaWriteOffRepository } from "./write-off/infrastructure/prisma-write-off.repository.js";

export const COUNT_CONTROLLERS: readonly Type[] = [
  AdminStockCountsController,
  AdminStockCountValuesController,
  AdminStockWriteOffsController,
  AdminStockWriteOffValuesController,
  AdminStockApprovalsController,
];

/**
 * **Les inventaires, les pertes et leur approbation, câblés**
 * (`documentation/folie-shop/plan-stock.md`, § 5.8), avec ce que tout constat
 * partage : les étagères, les promesses en surplus, la cloche.
 */
export const COUNT_PROVIDERS: readonly Provider[] = [
  { provide: ShelfReader, useClass: PrismaShelfReader },
  { provide: ReservedStock, useClass: PrismaReservedStock },
  { provide: StockValueReader, useClass: PrismaStockValueReader },
  { provide: SourceMovementsReader, useClass: PrismaSourceMovementsReader },
  { provide: StockDocumentNumbering, useClass: PrismaStockDocumentNumbering },
  SurplusReservations,
  StockBell,
  { provide: ApprovalThresholdRepository, useClass: PrismaApprovalThresholdRepository },
  SetApprovalThresholdHandler,
  GetApprovalThresholdHandler,
  ListPendingApprovalsHandler,
  { provide: StockCountRepository, useClass: PrismaStockCountRepository },
  { provide: StockCountReader, useClass: PrismaStockCountReader },
  { provide: CountEntryLog, useClass: PrismaCountEntryLog },
  CountOpener,
  CountSettlement,
  OpenStockCountHandler,
  RecordCountScansHandler,
  SetCountedLineHandler,
  RecountLineHandler,
  DismissCountScanHandler,
  FinishStockCountHandler,
  ApproveStockCountHandler,
  SendBackStockCountHandler,
  CancelStockCountHandler,
  ListStockCountsHandler,
  GetStockCountHandler,
  GetStockCountValueHandler,
  { provide: WriteOffRepository, useClass: PrismaWriteOffRepository },
  { provide: WriteOffReader, useClass: PrismaWriteOffReader },
  FreeStock,
  DeclareWriteOffHandler,
  ApproveWriteOffHandler,
  RejectWriteOffHandler,
  ListWriteOffsHandler,
  GetWriteOffHandler,
  GetWriteOffValueHandler,
];
