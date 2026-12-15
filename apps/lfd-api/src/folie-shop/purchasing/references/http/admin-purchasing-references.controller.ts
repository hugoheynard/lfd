import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import type { ActiveWarehouse } from "../../../stock/channels/index.js";
import { ListCurrenciesQuery, type CurrencyView } from "../application/list-currencies.js";
import { ListDestinationWarehousesQuery } from "../application/list-destination-warehouses.js";

/**
 * **Ce qu'un écran des achats propose à choisir** : les devises acceptées et
 * les entrepôts en service (`plan-stock.md`, § 4.3, § 4.6).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/currencies` et
 * `/folie-shop/admin/purchasing/warehouses`.
 */
@Controller("admin/purchasing")
@AdminSurface("folie_shop_purchasing")
export class AdminPurchasingReferencesController {
  constructor(private readonly queries: QueryBus) {}

  @Get("currencies")
  currencies(): Promise<readonly CurrencyView[]> {
    return this.queries.execute<ListCurrenciesQuery, readonly CurrencyView[]>(
      new ListCurrenciesQuery(),
    );
  }

  @Get("warehouses")
  warehouses(): Promise<readonly ActiveWarehouse[]> {
    return this.queries.execute<ListDestinationWarehousesQuery, readonly ActiveWarehouse[]>(
      new ListDestinationWarehousesQuery(),
    );
  }
}
