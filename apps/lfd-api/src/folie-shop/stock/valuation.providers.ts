import type { Provider, Type } from "@nestjs/common";

import { SalesCostReader } from "./channels/sales-cost.reader.js";
import { StockValuationReader } from "./channels/stock-valuation.reader.js";
import { ExportStockMonthHandler } from "./valuation/application/export-stock-month.js";
import { GetCurrentStockValueHandler } from "./valuation/application/get-current-stock-value.js";
import { GetItemStockValueHandler } from "./valuation/application/get-item-stock-value.js";
import { GetPastStockValueHandler } from "./valuation/application/get-past-stock-value.js";
import { GetStockValuationHandler } from "./valuation/application/get-stock-valuation.js";
import { LedgerSalesCosts } from "./valuation/application/ledger-sales-costs.js";
import { LedgerStockValuation } from "./valuation/application/ledger-stock-valuation.js";
import { ListCostVariancesHandler } from "./valuation/application/list-cost-variances.js";
import { ListLossesHandler } from "./valuation/application/list-losses.js";
import { ListSalesCostsHandler } from "./valuation/application/list-sales-costs.js";
import { SourceDocuments } from "./valuation/application/source-documents.js";
import { CostVariancesReader } from "./valuation/domain/ports/cost-variances.reader.js";
import { LedgerSumsReader } from "./valuation/domain/ports/ledger-sums.reader.js";
import { LossesReader } from "./valuation/domain/ports/losses.reader.js";
import { StockDocumentsReader } from "./valuation/domain/ports/stock-documents.reader.js";
import { StockHoldingsReader } from "./valuation/domain/ports/stock-holdings.reader.js";
import { AdminStockValuationController } from "./valuation/http/admin-stock-valuation.controller.js";
import { PrismaCostVariancesReader } from "./valuation/infrastructure/prisma-cost-variances.reader.js";
import { PrismaLedgerSumsReader } from "./valuation/infrastructure/prisma-ledger-sums.reader.js";
import { PrismaLossesReader } from "./valuation/infrastructure/prisma-losses.reader.js";
import { PrismaStockDocumentsReader } from "./valuation/infrastructure/prisma-stock-documents.reader.js";
import { PrismaStockHoldingsReader } from "./valuation/infrastructure/prisma-stock-holdings.reader.js";

export const VALUATION_CONTROLLERS: readonly Type[] = [AdminStockValuationController];

/**
 * **Ce que vaut le stock, câblé** (`documentation/folie-shop/plan-stock.md`,
 * § 9.3) : des lectures seulement, rien n'y écrit. `CostDocumentsReader` n'est
 * pas ici : `folie-shop/purchase-receipt-feed.module.ts` le relie.
 */
export const VALUATION_PROVIDERS: readonly Provider[] = [
  { provide: StockHoldingsReader, useClass: PrismaStockHoldingsReader },
  { provide: LedgerSumsReader, useClass: PrismaLedgerSumsReader },
  { provide: CostVariancesReader, useClass: PrismaCostVariancesReader },
  { provide: LossesReader, useClass: PrismaLossesReader },
  { provide: StockDocumentsReader, useClass: PrismaStockDocumentsReader },
  { provide: StockValuationReader, useClass: LedgerStockValuation },
  { provide: SalesCostReader, useClass: LedgerSalesCosts },
  SourceDocuments,
  GetCurrentStockValueHandler,
  GetItemStockValueHandler,
  GetPastStockValueHandler,
  GetStockValuationHandler,
  ListSalesCostsHandler,
  ListLossesHandler,
  ListCostVariancesHandler,
  ExportStockMonthHandler,
];
