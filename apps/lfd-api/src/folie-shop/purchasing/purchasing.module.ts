import { Module } from "@nestjs/common";

import { Journal } from "../../platform/journal/journal.js";
import { FolieShopCatalogueModule } from "../catalogue/catalogue.module.js";
import {
  FolieShopPlatformJournalModule,
  PLATFORM_JOURNAL,
} from "../catalogue/channels/platform-journal.module.js";
import { FolieShopStockModule } from "../stock/stock.module.js";
import { IncomingSupplyReader } from "./channels/incoming-supply.reader.js";
import { PurchasingAnnouncer } from "./channels/purchasing-announcer.js";
import { SupplierLiabilityReader } from "./channels/supplier-liability.reader.js";
import { PLANNING_CONTROLLERS, PLANNING_PROVIDERS } from "./planning.providers.js";
import { AddPackLineHandler } from "./purchase-order/application/add-pack-line.js";
import { AddPieceLineHandler } from "./purchase-order/application/add-piece-line.js";
import { CancelPurchaseOrderHandler } from "./purchase-order/application/cancel-purchase-order.js";
import { ChangeEstimatedArrivalHandler } from "./purchase-order/application/change-estimated-arrival.js";
import { ChangeSupplierOrderReferenceHandler } from "./purchase-order/application/change-supplier-order-reference.js";
import { ChangeOrderSeasonHandler } from "./purchase-order/application/change-order-season.js";
import { ClosePurchaseOrderHandler } from "./purchase-order/application/close-purchase-order.js";
import { DraftPurchaseOrderHandler } from "./purchase-order/application/draft-purchase-order.js";
import { GetPurchaseOrderPricingHandler } from "./purchase-order/application/get-purchase-order-pricing.js";
import { GetPurchaseOrderHandler } from "./purchase-order/application/get-purchase-order.js";
import { ListPurchaseOrdersHandler } from "./purchase-order/application/list-purchase-orders.js";
import { PlacePurchaseOrderHandler } from "./purchase-order/application/place-purchase-order.js";
import { PricePurchaseOrderLineHandler } from "./purchase-order/application/price-purchase-order-line.js";
import { ReducePurchaseOrderLineHandler } from "./purchase-order/application/reduce-purchase-order-line.js";
import { RemovePurchaseOrderLineHandler } from "./purchase-order/application/remove-purchase-order-line.js";
import { PurchaseOrderNumbering } from "./purchase-order/domain/ports/purchase-order-numbering.js";
import { PurchaseOrderPricingReader } from "./purchase-order/domain/ports/purchase-order-pricing.reader.js";
import { PurchaseOrderReader } from "./purchase-order/domain/ports/purchase-order.reader.js";
import { PurchaseOrderRepository } from "./purchase-order/domain/ports/purchase-order.repository.js";
import { ShippedOrderPieces } from "./purchase-order/domain/ports/shipped-order-pieces.js";
import { AdminPurchaseOrderPricesController } from "./purchase-order/http/admin-purchase-order-prices.controller.js";
import { AdminPurchaseOrdersController } from "./purchase-order/http/admin-purchase-orders.controller.js";
import { PrismaPurchaseOrderNumbering } from "./purchase-order/infrastructure/prisma-purchase-order-numbering.js";
import { PrismaPurchaseOrderPricingReader } from "./purchase-order/infrastructure/prisma-purchase-order-pricing.reader.js";
import { PrismaPurchaseOrderReader } from "./purchase-order/infrastructure/prisma-purchase-order.reader.js";
import { PrismaPurchaseOrderRepository } from "./purchase-order/infrastructure/prisma-purchase-order.repository.js";
import { PrismaShippedOrderPieces } from "./purchase-order/infrastructure/prisma-shipped-order-pieces.js";
import { CatalogueAndKitStandings } from "./shared/application/sku-standings.js";
import { SkuStandingsReader } from "./shared/domain/ports/sku-standings.reader.js";
import { ListCurrenciesHandler } from "./references/application/list-currencies.js";
import { ListDestinationWarehousesHandler } from "./references/application/list-destination-warehouses.js";
import { SearchCategoriesHandler } from "./references/application/search-categories.js";
import { SearchProductsHandler } from "./references/application/search-products.js";
import { AdminPurchasingReferencesController } from "./references/http/admin-purchasing-references.controller.js";
import { RECEIVING_IMPLEMENTATIONS, RECEIVING_PROVIDERS } from "./receiving.providers.js";
import { SHIPMENT_CONTROLLERS, SHIPMENT_PROVIDERS } from "./shipment.providers.js";
import {
  SUPPLIER_INVOICE_CONTROLLERS,
  SUPPLIER_INVOICE_PROVIDERS,
} from "./supplier-invoice.providers.js";
import {
  SUPPLIER_RETURN_CONTROLLERS,
  SUPPLIER_RETURN_PROVIDERS,
} from "./supplier-return.providers.js";
import { ArchiveSupplierPackHandler } from "./supplier-pack/application/archive-supplier-pack.js";
import { DeclareSupplierPackHandler } from "./supplier-pack/application/declare-supplier-pack.js";
import { GetSupplierPackHandler } from "./supplier-pack/application/get-supplier-pack.js";
import { ListSupplierPacksHandler } from "./supplier-pack/application/list-supplier-packs.js";
import { SupplierPackReader } from "./supplier-pack/domain/ports/supplier-pack.reader.js";
import { SupplierPackRepository } from "./supplier-pack/domain/ports/supplier-pack.repository.js";
import { AdminSupplierPacksController } from "./supplier-pack/http/admin-supplier-packs.controller.js";
import { PrismaSupplierPackReader } from "./supplier-pack/infrastructure/prisma-supplier-pack.reader.js";
import { PrismaSupplierPackRepository } from "./supplier-pack/infrastructure/prisma-supplier-pack.repository.js";
import { ArchiveSupplierHandler } from "./supplier/application/archive-supplier.js";
import { ChangeSupplierDetailsHandler } from "./supplier/application/change-supplier-details.js";
import { DeclareSupplierHandler } from "./supplier/application/declare-supplier.js";
import { GetSupplierHandler } from "./supplier/application/get-supplier.js";
import { ListSuppliersHandler } from "./supplier/application/list-suppliers.js";
import { RestoreSupplierHandler } from "./supplier/application/restore-supplier.js";
import { SupplierNameHolders } from "./supplier/domain/ports/supplier-name-holders.js";
import { SupplierOpenInvoices } from "./supplier/domain/ports/supplier-open-invoices.js";
import { SupplierOpenOrders } from "./supplier/domain/ports/supplier-open-orders.js";
import { SupplierReader } from "./supplier/domain/ports/supplier.reader.js";
import { SupplierRepository } from "./supplier/domain/ports/supplier.repository.js";
import { AdminSuppliersController } from "./supplier/http/admin-suppliers.controller.js";
import { PrismaSupplierNameHolders } from "./supplier/infrastructure/prisma-supplier-name-holders.js";
import { PrismaSupplierOpenInvoices } from "./supplier/infrastructure/prisma-supplier-open-invoices.js";
import { PrismaSupplierOpenOrders } from "./supplier/infrastructure/prisma-supplier-open-orders.js";
import { PrismaSupplierReader } from "./supplier/infrastructure/prisma-supplier.reader.js";
import { PrismaSupplierRepository } from "./supplier/infrastructure/prisma-supplier.repository.js";

/**
 * **Les achats de la Folie Shop** — fournisseurs, cartons fournisseur,
 * commandes fournisseur, conteneurs, factures et retours au fournisseur, et
 * ce qui les prépare : saisons, budget d'achat, prévisions, propositions
 * (`documentation/folie-shop/plan-stock.md`, § 4, § 10.3).
 *
 * Il lit le catalogue (un SKU est-il commandable ?) et le stock (la
 * destination est-elle un entrepôt en service ?) par les lectures que leurs
 * modules exportent, jamais leurs tables. Il publie
 * l'à venir (`IncomingSupplyReader`) et ce qui est dû
 * (`SupplierLiabilityReader`), et implémente ce que le stock leur demande pour
 * une réception (`receiving/`). Un coût connu après elle passe par le comptoir
 * que le stock publie (`StockRevaluationDesk`), un retour au fournisseur par
 * `SupplierReturnDesk`.
 */
@Module({
  imports: [FolieShopCatalogueModule, FolieShopStockModule, FolieShopPlatformJournalModule],
  controllers: [
    AdminSuppliersController,
    AdminSupplierPacksController,
    AdminPurchaseOrdersController,
    AdminPurchaseOrderPricesController,
    AdminPurchasingReferencesController,
    ...SHIPMENT_CONTROLLERS,
    ...SUPPLIER_INVOICE_CONTROLLERS,
    ...SUPPLIER_RETURN_CONTROLLERS,
    ...PLANNING_CONTROLLERS,
  ],
  providers: [
    PurchasingAnnouncer,
    // Tout handler des achats qui injecte `Journal` reçoit le journal annonceur :
    // un fait de `PURCHASING_DURABLE_FACTS` part dans la boîte d'envoi au moment
    // où il s'inscrit, dans la transaction du geste.
    {
      provide: Journal,
      useFactory: (announcer: PurchasingAnnouncer, platform: Journal) =>
        announcer.alongside(platform),
      inject: [PurchasingAnnouncer, PLATFORM_JOURNAL],
    },
    { provide: SupplierRepository, useClass: PrismaSupplierRepository },
    { provide: SupplierReader, useClass: PrismaSupplierReader },
    { provide: SupplierNameHolders, useClass: PrismaSupplierNameHolders },
    { provide: SupplierOpenOrders, useClass: PrismaSupplierOpenOrders },
    { provide: SupplierOpenInvoices, useClass: PrismaSupplierOpenInvoices },
    { provide: SkuStandingsReader, useClass: CatalogueAndKitStandings },
    DeclareSupplierHandler,
    ChangeSupplierDetailsHandler,
    ArchiveSupplierHandler,
    RestoreSupplierHandler,
    ListSuppliersHandler,
    GetSupplierHandler,
    { provide: SupplierPackRepository, useClass: PrismaSupplierPackRepository },
    { provide: SupplierPackReader, useClass: PrismaSupplierPackReader },
    DeclareSupplierPackHandler,
    ArchiveSupplierPackHandler,
    ListSupplierPacksHandler,
    GetSupplierPackHandler,
    { provide: PurchaseOrderRepository, useClass: PrismaPurchaseOrderRepository },
    { provide: PurchaseOrderReader, useClass: PrismaPurchaseOrderReader },
    { provide: PurchaseOrderPricingReader, useClass: PrismaPurchaseOrderPricingReader },
    { provide: PurchaseOrderNumbering, useClass: PrismaPurchaseOrderNumbering },
    { provide: ShippedOrderPieces, useClass: PrismaShippedOrderPieces },
    DraftPurchaseOrderHandler,
    AddPieceLineHandler,
    AddPackLineHandler,
    RemovePurchaseOrderLineHandler,
    ReducePurchaseOrderLineHandler,
    PricePurchaseOrderLineHandler,
    ChangeEstimatedArrivalHandler,
    ChangeSupplierOrderReferenceHandler,
    ChangeOrderSeasonHandler,
    PlacePurchaseOrderHandler,
    CancelPurchaseOrderHandler,
    ClosePurchaseOrderHandler,
    ListPurchaseOrdersHandler,
    GetPurchaseOrderHandler,
    GetPurchaseOrderPricingHandler,
    ListCurrenciesHandler,
    ListDestinationWarehousesHandler,
    SearchProductsHandler,
    SearchCategoriesHandler,
    ...SHIPMENT_PROVIDERS,
    ...RECEIVING_PROVIDERS,
    ...SUPPLIER_INVOICE_PROVIDERS,
    ...SUPPLIER_RETURN_PROVIDERS,
    ...PLANNING_PROVIDERS,
  ],
  exports: [IncomingSupplyReader, SupplierLiabilityReader, ...RECEIVING_IMPLEMENTATIONS],
})
export class FolieShopPurchasingModule {}
