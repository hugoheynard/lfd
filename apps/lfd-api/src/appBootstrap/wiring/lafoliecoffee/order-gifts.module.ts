import { Global, Module } from "@nestjs/common";

import { OrderGiftHolding } from "../../../lafoliecoffee/order-gifts/application/services/order-gift-holding.js";
import { OrderGiftFollowing } from "../../../lafoliecoffee/order-gifts/application/services/order-gift-following.js";
import { OrderGiftsModule } from "../../../lafoliecoffee/order-gifts/order-gifts.module.js";
import {
  OrderGiftRevising,
  OrderGifts,
} from "../../../lafoliecoffee/orders/domain/ports/order-gifts.js";

/**
 * Le fil qui relie **la commande à ses cadeaux**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, § 2 bis).
 *
 * La commande déclare ce dont elle a besoin — proposer et engager à la passation,
 * suivre une modification — et `order-gifts/` y répond, parce qu'il possède les
 * offres. `@Global` pour la même raison que `LoyaltyVoucherModule` : `orders` ne
 * peut pas importer un contexte qui dépend de lui.
 */
@Global()
@Module({
  imports: [OrderGiftsModule],
  providers: [
    { provide: OrderGifts, useExisting: OrderGiftHolding },
    { provide: OrderGiftRevising, useExisting: OrderGiftFollowing },
  ],
  exports: [OrderGifts, OrderGiftRevising],
})
export class OrderGiftsWiringModule {}
