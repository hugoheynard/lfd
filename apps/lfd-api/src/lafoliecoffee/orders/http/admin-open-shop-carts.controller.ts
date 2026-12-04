import type { AdminOpenShopCartView } from "@lfd/contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { ListOpenShopCartsQuery } from "../application/queries/list-open-shop-carts.query.js";

/**
 * Les **paniers pros en cours de construction**, vus du staff : ce que les
 * clients composent pour leur société dans la boutique, avant de commander.
 *
 * Sous `b2b_orders`, comme la lecture des commandes : c'est la commande de
 * demain qu'on regarde se former, pas un geste de saisie.
 */
@Controller("admin/shop-carts")
@AdminSurface("b2b_orders")
export class AdminOpenShopCartsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @RequirePermission("b2b_orders:read")
  async list(): Promise<readonly AdminOpenShopCartView[]> {
    return this.queries.execute<ListOpenShopCartsQuery, readonly AdminOpenShopCartView[]>(
      new ListOpenShopCartsQuery(),
    );
  }
}
