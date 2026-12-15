import type { Provider, Type } from "@nestjs/common";

import { AttachUnexpectedItemHandler } from "./receipt/application/attach-unexpected-item.js";
import { ChangeReceivingBinHandler } from "./receipt/application/change-receiving-bin.js";
import { CorrectReceiptCountHandler } from "./receipt/application/correct-receipt-count.js";
import { DeclareOffOrderItemHandler } from "./receipt/application/declare-off-order-item.js";
import { DismissReceiptScanHandler } from "./receipt/application/dismiss-receipt-scan.js";
import { GetReceiptValueHandler } from "./receipt/application/get-receipt-value.js";
import { GetReceiptHandler } from "./receipt/application/get-receipt.js";
import { ListAttachableItemsHandler } from "./receipt/application/list-attachable-items.js";
import { ListAwaitedShipmentsHandler } from "./receipt/application/list-awaited-shipments.js";
import { ListReceiptsHandler } from "./receipt/application/list-receipts.js";
import { OpenReceiptHandler } from "./receipt/application/open-receipt.js";
import { RecordReceiptScansHandler } from "./receipt/application/record-receipt-scans.js";
import { SetReceiptRateHandler } from "./receipt/application/set-receipt-rate.js";
import { ValidateReceiptHandler } from "./receipt/application/validate-receipt.js";
import {
  NoReceiptAllocation,
  ReceiptAllocationPolicy,
} from "./receipt/domain/ports/receipt-allocation.policy.js";
import { ReceiptScanLog } from "./receipt/domain/ports/receipt-scan-log.js";
import { ReceiptValuesReader } from "./receipt/domain/ports/receipt-values.reader.js";
import { ReceiptReader } from "./receipt/domain/ports/receipt.reader.js";
import { ReceiptRepository } from "./receipt/domain/ports/receipt.repository.js";
import { WarehouseQuarantines } from "./receipt/domain/ports/warehouse-quarantines.js";
import { AdminStockReceiptValuesController } from "./receipt/http/admin-stock-receipt-values.controller.js";
import { AdminStockReceiptsController } from "./receipt/http/admin-stock-receipts.controller.js";
import { PrismaReceiptScanLog } from "./receipt/infrastructure/prisma-receipt-scan-log.js";
import { PrismaReceiptValuesReader } from "./receipt/infrastructure/prisma-receipt-values.reader.js";
import { PrismaReceiptReader } from "./receipt/infrastructure/prisma-receipt.reader.js";
import { PrismaReceiptRepository } from "./receipt/infrastructure/prisma-receipt.repository.js";
import { PrismaWarehouseQuarantines } from "./receipt/infrastructure/prisma-warehouse-quarantines.js";

export const RECEIPT_CONTROLLERS: readonly Type[] = [
  AdminStockReceiptsController,
  AdminStockReceiptValuesController,
];

/**
 * **Les réceptions, câblées** (`documentation/folie-shop/plan-stock.md`,
 * § 4.6, § 5.6, § 9.1). À part du module, qui resterait sinon au-delà de la
 * taille d'un fichier. Les ports des achats (`channels/purchasing/`) ne sont
 * pas ici : `folie-shop/purchase-receipt-feed.module.ts` les relie.
 */
export const RECEIPT_PROVIDERS: readonly Provider[] = [
  { provide: ReceiptRepository, useClass: PrismaReceiptRepository },
  { provide: ReceiptReader, useClass: PrismaReceiptReader },
  { provide: ReceiptValuesReader, useClass: PrismaReceiptValuesReader },
  { provide: ReceiptScanLog, useClass: PrismaReceiptScanLog },
  { provide: WarehouseQuarantines, useClass: PrismaWarehouseQuarantines },
  { provide: ReceiptAllocationPolicy, useClass: NoReceiptAllocation },
  OpenReceiptHandler,
  ChangeReceivingBinHandler,
  RecordReceiptScansHandler,
  DismissReceiptScanHandler,
  CorrectReceiptCountHandler,
  AttachUnexpectedItemHandler,
  DeclareOffOrderItemHandler,
  SetReceiptRateHandler,
  ValidateReceiptHandler,
  ListReceiptsHandler,
  GetReceiptHandler,
  GetReceiptValueHandler,
  ListAwaitedShipmentsHandler,
  ListAttachableItemsHandler,
];
