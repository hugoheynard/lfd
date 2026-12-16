import type { Provider, Type } from "@nestjs/common";

import { ListArchivedProductStockHandler } from "./catalogue-follow/application/list-archived-product-stock.js";
import { ListVariantsWithoutStockHandler } from "./catalogue-follow/application/list-variants-without-stock.js";
import { StockTotalsReader } from "./catalogue-follow/domain/stock-totals.reader.js";
import { AdminStockCatalogueController } from "./catalogue-follow/http/admin-stock-catalogue.controller.js";
import { PrismaStockTotalsReader } from "./catalogue-follow/infrastructure/prisma-stock-totals.reader.js";
import { ListOpenDiscrepanciesHandler } from "./discrepancy/application/list-open-discrepancies.js";
import { OpenDiscrepancyCountHandler } from "./discrepancy/application/open-discrepancy-count.js";
import { StockDiscrepancyReader } from "./discrepancy/domain/ports/stock-discrepancy.reader.js";
import { StockDiscrepancyRepository } from "./discrepancy/domain/ports/stock-discrepancy.repository.js";
import { AdminStockDiscrepanciesController } from "./discrepancy/http/admin-stock-discrepancies.controller.js";
import { PrismaStockDiscrepancyReader } from "./discrepancy/infrastructure/prisma-stock-discrepancy.reader.js";
import { PrismaStockDiscrepancyRepository } from "./discrepancy/infrastructure/prisma-stock-discrepancy.repository.js";
import { GetShopSalesHandler } from "./shop-sales/application/get-shop-sales.js";
import { ListShopSalesHandler } from "./shop-sales/application/list-shop-sales.js";
import { RecordShopSalesHandler } from "./shop-sales/application/record-shop-sales.js";
import { SalesDiscrepancies } from "./shop-sales/application/sales-discrepancies.js";
import { SalesSettlement } from "./shop-sales/application/sales-settlement.js";
import { ShopSalesReader } from "./shop-sales/domain/ports/shop-sales.reader.js";
import { ShopSalesRepository } from "./shop-sales/domain/ports/shop-sales.repository.js";
import { AdminShopSalesController } from "./shop-sales/http/admin-shop-sales.controller.js";
import { PrismaShopSalesReader } from "./shop-sales/infrastructure/prisma-shop-sales.reader.js";
import { PrismaShopSalesRepository } from "./shop-sales/infrastructure/prisma-shop-sales.repository.js";

export const SHOP_SALES_CONTROLLERS: readonly Type[] = [
  AdminShopSalesController,
  AdminStockDiscrepanciesController,
  AdminStockCatalogueController,
];

/**
 * **Les ventes de boutique saisies, leurs écarts, et le stock face au
 * catalogue, câblés** (`documentation/folie-shop/plan-stock.md`, § 8, § 12).
 */
export const SHOP_SALES_PROVIDERS: readonly Provider[] = [
  { provide: ShopSalesRepository, useClass: PrismaShopSalesRepository },
  { provide: ShopSalesReader, useClass: PrismaShopSalesReader },
  SalesSettlement,
  SalesDiscrepancies,
  RecordShopSalesHandler,
  ListShopSalesHandler,
  GetShopSalesHandler,
  { provide: StockDiscrepancyRepository, useClass: PrismaStockDiscrepancyRepository },
  { provide: StockDiscrepancyReader, useClass: PrismaStockDiscrepancyReader },
  ListOpenDiscrepanciesHandler,
  OpenDiscrepancyCountHandler,
  { provide: StockTotalsReader, useClass: PrismaStockTotalsReader },
  ListArchivedProductStockHandler,
  ListVariantsWithoutStockHandler,
];
