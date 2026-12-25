import { Global, Module } from "@nestjs/common";

import { CatalogModule } from "../../../lafoliecoffee/catalog/catalog.module.js";
import { GiftValuesReader } from "../../../lafoliecoffee/order-gifts/domain/ports/gift-values.reader.js";
import { OrderEntryGiftValues } from "../../../lafoliecoffee/orders/application/services/order-entry-gift-values.js";

/**
 * **La valeur d'un cadeau** (`documentation/promotions/plan-une-seule-bouteille.md`,
 * U2). Les cadeaux déclarent le port, la commande l'implémente sur le catalogue qui
 * chiffre ses lignes. `@Global` : `order-gifts/` ne peut pas importer `orders`, qui
 * dépend déjà de lui par `OrderGiftsWiringModule`.
 */
@Global()
@Module({
  imports: [CatalogModule],
  providers: [{ provide: GiftValuesReader, useClass: OrderEntryGiftValues }],
  exports: [GiftValuesReader],
})
export class GiftValuesModule {}
