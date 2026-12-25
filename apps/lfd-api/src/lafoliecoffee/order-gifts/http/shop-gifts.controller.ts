import type { ShopGiftsView } from "@lfd/shop-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../platform/auth/public.decorator.js";
import { ListShopGiftsQuery } from "../application/queries/list-shop-gifts.query.js";

/**
 * **Les offres cadeau, sans connexion** — celles des particuliers. Aucun
 * paramètre d'audience : un visiteur ne lit pas les offres des professionnels.
 * Un client reconnu lit `/shop/gifts/mine`.
 *
 * Surface anonyme ⇒ même débit resserré que les autres lectures publiques de
 * la boutique (60/min/IP).
 */
@Controller("shop/gifts")
@Public()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class ShopGiftsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  read(): Promise<ShopGiftsView> {
    return this.queries.execute<ListShopGiftsQuery, ShopGiftsView>(new ListShopGiftsQuery(null));
  }
}
