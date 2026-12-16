import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type {
  DirectoryCategory,
  DirectoryPage,
  DirectoryProduct,
} from "../../../catalogue/channels/index.js";
import type { ActiveWarehouse } from "../../../stock/channels/index.js";
import { ListCurrenciesQuery, type CurrencyView } from "../application/list-currencies.js";
import { ListDestinationWarehousesQuery } from "../application/list-destination-warehouses.js";
import { SearchCategoriesQuery } from "../application/search-categories.js";
import { SearchProductsQuery } from "../application/search-products.js";
import {
  directoryQuerySchema,
  productDirectoryQuerySchema,
  type DirectoryQuery,
  type ProductDirectoryQuery,
} from "./reference-payloads.js";

/**
 * **Ce qu'un écran des achats propose à choisir** : les devises acceptées, les
 * entrepôts en service, les produits et les catégories (`plan-stock.md`, § 4.3,
 * § 4.6, § 10.3 bis). Sous le droit des achats seul : ni celui du stock, ni
 * celui du catalogue.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/currencies`,
 * `…/warehouses`, `…/products` et `…/categories`.
 */
@Controller("admin/purchasing")
@AdminSurface("folie_shop_purchasing")
export class AdminPurchasingReferencesController {
  constructor(private readonly queries: QueryBus) {}

  @Get("currencies")
  @AgentRead("Les devises acceptées pour les achats de la Folie Shop")
  currencies(): Promise<readonly CurrencyView[]> {
    return this.queries.execute<ListCurrenciesQuery, readonly CurrencyView[]>(
      new ListCurrenciesQuery(),
    );
  }

  @Get("warehouses")
  @AgentRead("Les entrepôts où la Folie Shop peut faire livrer une commande fournisseur")
  warehouses(): Promise<readonly ActiveWarehouse[]> {
    return this.queries.execute<ListDestinationWarehousesQuery, readonly ActiveWarehouse[]>(
      new ListDestinationWarehousesQuery(),
    );
  }

  /** Par nom, une page à la fois ; `?search=` : un morceau du nom ou du code ; `?withArchived=true` : les archivés aussi. */
  @Get("products")
  @AgentRead("Les produits de la Folie Shop à choisir pour un achat ou une saison, par nom ou code")
  products(
    @Query(new ZodQuery(productDirectoryQuerySchema))
    { search, withArchived, offset, limit }: ProductDirectoryQuery,
  ): Promise<DirectoryPage<DirectoryProduct>> {
    return this.queries.execute<SearchProductsQuery, DirectoryPage<DirectoryProduct>>(
      new SearchProductsQuery({ search: search ?? null, withArchived, offset, limit }),
    );
  }

  /** Par nom, une page à la fois ; `?search=` : un morceau du nom. */
  @Get("categories")
  @AgentRead("Les catégories de la Folie Shop à choisir pour un budget ou un réglage d'achat")
  categories(
    @Query(new ZodQuery(directoryQuerySchema)) { search, offset, limit }: DirectoryQuery,
  ): Promise<DirectoryPage<DirectoryCategory>> {
    return this.queries.execute<SearchCategoriesQuery, DirectoryPage<DirectoryCategory>>(
      new SearchCategoriesQuery({ search: search ?? null, offset, limit }),
    );
  }
}
