import type { ShopGiftsView } from "@lfd/shop-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { ActingCompany } from "../../../platform/auth/acting-company.decorator.js";
import { ListShopGiftsQuery } from "../application/queries/list-shop-gifts.query.js";

/**
 * **Les offres cadeau d'un client reconnu** : sa clientèle se décide au serveur,
 * depuis la société agissante. Un contrôleur à part de `ShopGiftsController`,
 * `@Public()` au niveau de la classe : celui-ci est muré.
 */
@Controller("shop/gifts")
export class MyShopGiftsController {
  constructor(private readonly queries: QueryBus) {}

  @Get("mine")
  read(@ActingCompany() companyId: string | null): Promise<ShopGiftsView> {
    return this.queries.execute<ListShopGiftsQuery, ShopGiftsView>(
      new ListShopGiftsQuery(companyId),
    );
  }
}
