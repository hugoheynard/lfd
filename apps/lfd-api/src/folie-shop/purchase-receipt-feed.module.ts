import { Global, Module } from "@nestjs/common";

import { FolieShopPurchasingModule } from "./purchasing/purchasing.module.js";
import { PurchasingReceiptDesk } from "./purchasing/receiving/application/purchasing-receipt-desk.js";
import { PrismaAnnouncedPackagesReader } from "./purchasing/receiving/infrastructure/prisma-announced-packages.reader.js";
import { PrismaArrivedShipmentsReader } from "./purchasing/receiving/infrastructure/prisma-arrived-shipments.reader.js";
import { PrismaAttachableItemsReader } from "./purchasing/receiving/infrastructure/prisma-attachable-items.reader.js";
import { PrismaCostDocumentsReader } from "./purchasing/receiving/infrastructure/prisma-cost-documents.reader.js";
import {
  AnnouncedPackagesReader,
  ArrivedShipmentsReader,
  AttachableItemsReader,
  CostDocumentsReader,
  PurchaseReceiptDesk,
} from "./stock/channels/purchasing/index.js";

/**
 * **Le fil de la réception, relié** (`documentation/folie-shop/plan-stock.md`,
 * § 5.6) : le stock DÉCLARE ce qu'il demande aux achats
 * (`stock/channels/purchasing/`), les achats l'implémentent, et seule la
 * racine du bloc connaît les deux.
 *
 * Il rend aussi au stock ce que les achats publient (`IncomingSupplyReader`,
 * § 5.5), en réexportant leur module.
 *
 * `@Global` parce que le consommateur est le stock, que les achats importent
 * déjà : un import en retour ferait un cycle de modules.
 */
@Global()
@Module({
  imports: [FolieShopPurchasingModule],
  providers: [
    { provide: PurchaseReceiptDesk, useExisting: PurchasingReceiptDesk },
    { provide: ArrivedShipmentsReader, useExisting: PrismaArrivedShipmentsReader },
    { provide: AnnouncedPackagesReader, useExisting: PrismaAnnouncedPackagesReader },
    { provide: AttachableItemsReader, useExisting: PrismaAttachableItemsReader },
    { provide: CostDocumentsReader, useExisting: PrismaCostDocumentsReader },
  ],
  exports: [
    PurchaseReceiptDesk,
    ArrivedShipmentsReader,
    AnnouncedPackagesReader,
    AttachableItemsReader,
    CostDocumentsReader,
    FolieShopPurchasingModule,
  ],
})
export class FolieShopPurchaseReceiptFeedModule {}
