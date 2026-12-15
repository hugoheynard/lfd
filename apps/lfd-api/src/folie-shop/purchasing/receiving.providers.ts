import type { Provider } from "@nestjs/common";

import { PurchasingReceiptDesk } from "./receiving/application/purchasing-receipt-desk.js";
import { PurchaseReceipts } from "./receiving/domain/ports/purchase-receipts.js";
import { PrismaAnnouncedPackagesReader } from "./receiving/infrastructure/prisma-announced-packages.reader.js";
import { PrismaArrivedShipmentsReader } from "./receiving/infrastructure/prisma-arrived-shipments.reader.js";
import { PrismaAttachableItemsReader } from "./receiving/infrastructure/prisma-attachable-items.reader.js";
import { PrismaCostDocumentsReader } from "./receiving/infrastructure/prisma-cost-documents.reader.js";
import { PrismaPurchaseReceipts } from "./receiving/infrastructure/prisma-purchase-receipts.js";

/**
 * Ce que les achats implémentent pour la réception et la valeur du stock
 * (`stock/channels/purchasing/`) ; `folie-shop/purchase-receipt-feed.module.ts`
 * les relie aux ports.
 */
export const RECEIVING_IMPLEMENTATIONS = [
  PurchasingReceiptDesk,
  PrismaArrivedShipmentsReader,
  PrismaAnnouncedPackagesReader,
  PrismaAttachableItemsReader,
  PrismaCostDocumentsReader,
] as const;

/** **Le reçu des commandes, câblé** (`documentation/folie-shop/plan-stock.md`, § 5.6). */
export const RECEIVING_PROVIDERS: readonly Provider[] = [
  { provide: PurchaseReceipts, useClass: PrismaPurchaseReceipts },
  ...RECEIVING_IMPLEMENTATIONS,
];
