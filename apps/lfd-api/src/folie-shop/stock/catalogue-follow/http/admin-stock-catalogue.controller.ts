import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import type { ActiveVariant } from "../../../catalogue/channels/index.js";
import {
  ListArchivedProductStockQuery,
  type ArchivedProductStock,
} from "../application/list-archived-product-stock.js";
import { ListVariantsWithoutStockQuery } from "../application/list-variants-without-stock.js";

/**
 * **Le stock face au catalogue** (`plan-stock.md`, § 12) : ce qui reste d'un
 * produit archivé, et ce qui se vend sans une pièce.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/catalogue`.
 */
@Controller("admin/stock/catalogue")
@AdminSurface("folie_shop_stock")
export class AdminStockCatalogueController {
  constructor(private readonly queries: QueryBus) {}

  @Get("archived-products")
  archivedProducts(): Promise<readonly ArchivedProductStock[]> {
    return this.queries.execute<ListArchivedProductStockQuery, readonly ArchivedProductStock[]>(
      new ListArchivedProductStockQuery(),
    );
  }

  @Get("without-stock")
  withoutStock(): Promise<readonly ActiveVariant[]> {
    return this.queries.execute<ListVariantsWithoutStockQuery, readonly ActiveVariant[]>(
      new ListVariantsWithoutStockQuery(),
    );
  }
}
