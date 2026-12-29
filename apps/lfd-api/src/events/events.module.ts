import { Global, Module } from "@nestjs/common";

import { BrandModule } from "../platform/brand/brand.module.js";
import { EventOrderOrigins, EventPurchaseOrders } from "./channels/commerce/index.js";
import { AddEventOrderHandler } from "./event/application/commands/add-event-order.handler.js";
import { ArchiveEventOrderHandler } from "./event/application/commands/archive-event-order.handler.js";
import { ArchiveEventHandler } from "./event/application/commands/archive-event.handler.js";
import { DeclareEventHandler } from "./event/application/commands/declare-event.handler.js";
import { RemoveEventContactHandler } from "./event/application/commands/remove-event-contact.handler.js";
import { ReviseEventOrderHandler } from "./event/application/commands/revise-event-order.handler.js";
import { ReviseEventHandler } from "./event/application/commands/revise-event.handler.js";
import { SetEventContactHandler } from "./event/application/commands/set-event-contact.handler.js";
import { SetEventOrderLinesHandler } from "./event/application/commands/set-event-order-lines.handler.js";
import { SetEventOrderTermsHandler } from "./event/application/commands/set-event-order-terms.handler.js";
import { SetEventQuoteHandler } from "./event/application/commands/set-event-quote.handler.js";
import { GetEventHandler } from "./event/application/queries/get-event.handler.js";
import { ListEventArticlesHandler } from "./event/application/queries/list-event-articles.handler.js";
import { ListEventsHandler } from "./event/application/queries/list-events.handler.js";
import { EventReader } from "./event/domain/ports/event.reader.js";
import { EventRepository } from "./event/domain/ports/event.repository.js";
import { AdminEventArticlesController } from "./event/http/admin-event-articles.controller.js";
import { AdminEventContactController } from "./event/http/admin-event-contact.controller.js";
import { AdminEventOrdersController } from "./event/http/admin-event-orders.controller.js";
import { AdminEventsController } from "./event/http/admin-events.controller.js";
import { PrismaEventReader } from "./event/infrastructure/prisma-event.reader.js";
import { PrismaEventRepository } from "./event/infrastructure/prisma-event.repository.js";
import { ArchiveFunctionSheetHandler } from "./function-sheet/application/commands/archive-function-sheet.handler.js";
import { DepositFunctionSheetHandler } from "./function-sheet/application/commands/deposit-function-sheet.handler.js";
import { ReplaceFunctionSheetHandler } from "./function-sheet/application/commands/replace-function-sheet.handler.js";
import { SetFunctionSheetDayHandler } from "./function-sheet/application/commands/set-function-sheet-day.handler.js";
import { GetFunctionSheetFileHandler } from "./function-sheet/application/queries/get-function-sheet-file.handler.js";
import { FunctionSheetReader } from "./function-sheet/domain/ports/function-sheet.reader.js";
import { AdminEventFunctionSheetsController } from "./function-sheet/http/admin-event-function-sheets.controller.js";
import { PrismaFunctionSheetReader } from "./function-sheet/infrastructure/prisma-function-sheet.reader.js";
import { CancelPurchaseOrderHandler } from "./purchase-order/application/commands/cancel-purchase-order.handler.js";
import { IssuePurchaseOrderHandler } from "./purchase-order/application/commands/issue-purchase-order.handler.js";
import { GetPurchaseOrderPdfHandler } from "./purchase-order/application/queries/get-purchase-order-pdf.handler.js";
import { GetPurchaseOrderSpecimenHandler } from "./purchase-order/application/queries/get-purchase-order-specimen.handler.js";
import { LivePurchaseOrders } from "./purchase-order/domain/ports/live-purchase-orders.js";
import { PurchaseOrderFileRepository } from "./purchase-order/domain/ports/purchase-order-file.repository.js";
import { PurchaseOrderNumbering } from "./purchase-order/domain/ports/purchase-order-numbering.js";
import { PurchaseOrderRecipients } from "./purchase-order/domain/ports/purchase-order-recipients.js";
import { PurchaseOrderReader } from "./purchase-order/domain/ports/purchase-order.reader.js";
import { AdminEventPurchaseOrderSpecimenController } from "./purchase-order/http/admin-event-purchase-order-specimen.controller.js";
import { AdminEventPurchaseOrdersController } from "./purchase-order/http/admin-event-purchase-orders.controller.js";
import { PrismaLivePurchaseOrders } from "./purchase-order/infrastructure/prisma-live-purchase-orders.js";
import { PrismaPurchaseOrderFileRepository } from "./purchase-order/infrastructure/prisma-purchase-order-file.repository.js";
import { PrismaPurchaseOrderNumbering } from "./purchase-order/infrastructure/prisma-purchase-order-numbering.js";
import { PrismaPurchaseOrderRecipients } from "./purchase-order/infrastructure/prisma-purchase-order-recipients.js";
import { PrismaPurchaseOrderReader } from "./purchase-order/infrastructure/prisma-purchase-order.reader.js";
import { ArchiveEventSupplierHandler } from "./supplier/application/commands/archive-event-supplier.handler.js";
import { CreateEventSupplierHandler } from "./supplier/application/commands/create-event-supplier.handler.js";
import { RestoreEventSupplierHandler } from "./supplier/application/commands/restore-event-supplier.handler.js";
import { ReviseEventSupplierHandler } from "./supplier/application/commands/revise-event-supplier.handler.js";
import { ListEventSuppliersHandler } from "./supplier/application/queries/list-event-suppliers.handler.js";
import { EventSupplierListRepository } from "./supplier/domain/ports/event-supplier-list.repository.js";
import { EventSupplierListing } from "./supplier/domain/ports/event-supplier-listing.js";
import { AdminEventSuppliersController } from "./supplier/http/admin-event-suppliers.controller.js";
import { PrismaEventSupplierListRepository } from "./supplier/infrastructure/prisma-event-supplier-list.repository.js";
import { PrismaEventSupplierListing } from "./supplier/infrastructure/prisma-event-supplier-listing.js";
import { GetSupplyDraftHandler } from "./supply-order/application/queries/get-supply-draft.handler.js";
import { OpenSupplyOrders } from "./supply-order/application/services/open-supply-orders.js";
import { SuppliedPurchaseOrders } from "./supply-order/application/services/supplied-purchase-orders.js";
import { SupplySubjects } from "./supply-order/application/services/supply-subjects.js";
import { LiveSupplyLinks } from "./supply-order/domain/ports/live-supply-links.js";
import { SupplyOrderFileRepository } from "./supply-order/domain/ports/supply-order-file.repository.js";
import { AdminEventSupplyController } from "./supply-order/http/admin-event-supply.controller.js";
import { PrismaEventOrderOrigins } from "./supply-order/infrastructure/prisma-event-order-origins.js";
import { PrismaLiveSupplyLinks } from "./supply-order/infrastructure/prisma-live-supply-links.js";
import { PrismaSupplyOrderFileRepository } from "./supply-order/infrastructure/prisma-supply-order-file.repository.js";

/**
 * **Le bloc des événements** : l'événement, son client, ses commandes et leurs
 * lignes, ses fournisseurs, leurs bons de commande, la commande de l'atelier et ses
 * fiches de fonction, dans le schéma `events` (`documentation/evenements/les-evenements.md`).
 * Il n'importe que le socle et la plateforme ; seule la racine l'importe.
 *
 * **Global** : le commerce n'importe que le canal, jamais ce module, et y trouve les
 * deux ports que le bloc publie.
 */
@Global()
@Module({
  imports: [BrandModule],
  controllers: [
    AdminEventsController,
    AdminEventOrdersController,
    AdminEventContactController,
    AdminEventArticlesController,
    AdminEventSuppliersController,
    AdminEventFunctionSheetsController,
    AdminEventPurchaseOrdersController,
    AdminEventPurchaseOrderSpecimenController,
    AdminEventSupplyController,
  ],
  providers: [
    DeclareEventHandler,
    ReviseEventHandler,
    SetEventOrderTermsHandler,
    SetEventQuoteHandler,
    ArchiveEventHandler,
    AddEventOrderHandler,
    ReviseEventOrderHandler,
    ArchiveEventOrderHandler,
    SetEventOrderLinesHandler,
    SetEventContactHandler,
    RemoveEventContactHandler,
    ListEventArticlesHandler,
    CreateEventSupplierHandler,
    ReviseEventSupplierHandler,
    ArchiveEventSupplierHandler,
    RestoreEventSupplierHandler,
    ListEventSuppliersHandler,
    ListEventsHandler,
    GetEventHandler,
    DepositFunctionSheetHandler,
    ArchiveFunctionSheetHandler,
    ReplaceFunctionSheetHandler,
    SetFunctionSheetDayHandler,
    GetFunctionSheetFileHandler,
    IssuePurchaseOrderHandler,
    CancelPurchaseOrderHandler,
    GetPurchaseOrderPdfHandler,
    GetPurchaseOrderSpecimenHandler,
    { provide: EventRepository, useClass: PrismaEventRepository },
    { provide: EventReader, useClass: PrismaEventReader },
    { provide: EventSupplierListRepository, useClass: PrismaEventSupplierListRepository },
    { provide: EventSupplierListing, useClass: PrismaEventSupplierListing },
    { provide: FunctionSheetReader, useClass: PrismaFunctionSheetReader },
    { provide: PurchaseOrderFileRepository, useClass: PrismaPurchaseOrderFileRepository },
    { provide: PurchaseOrderNumbering, useClass: PrismaPurchaseOrderNumbering },
    { provide: PurchaseOrderRecipients, useClass: PrismaPurchaseOrderRecipients },
    { provide: LivePurchaseOrders, useClass: PrismaLivePurchaseOrders },
    { provide: PurchaseOrderReader, useClass: PrismaPurchaseOrderReader },
    GetSupplyDraftHandler,
    SupplySubjects,
    OpenSupplyOrders,
    { provide: SupplyOrderFileRepository, useClass: PrismaSupplyOrderFileRepository },
    { provide: LiveSupplyLinks, useClass: PrismaLiveSupplyLinks },
    { provide: EventPurchaseOrders, useClass: SuppliedPurchaseOrders },
    { provide: EventOrderOrigins, useClass: PrismaEventOrderOrigins },
  ],
  exports: [EventPurchaseOrders, EventOrderOrigins],
})
export class EventsBlockModule {}
