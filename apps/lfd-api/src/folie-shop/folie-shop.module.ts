import { Module } from "@nestjs/common";
import { RouterModule } from "@nestjs/core";

import { FolieShopCatalogueModule } from "./catalogue/catalogue.module.js";
import { FolieShopPurchaseReceiptFeedModule } from "./purchase-receipt-feed.module.js";
import { FolieShopPurchasingModule } from "./purchasing/purchasing.module.js";
import { FolieShopStockModule } from "./stock/stock.module.js";

/**
 * **La Folie Shop** — la seconde application du processus, textile et goodies
 * (`documentation/folie-shop/plan-catalogue.md`, § 2–3).
 *
 * Ce module monte tout le bloc, et c'est ce qui le rend extractible : le jour
 * où une équipe, une charge ou l'isolement de la société textile le demande,
 * il se monte dans un autre `main.ts` et la passerelle redirige son préfixe
 * vers un autre backend, sans qu'une route ne change d'adresse.
 *
 * Le préfixe `folie-shop` dit l'APPLICATION, avant l'audience
 * (`/folie-shop/admin/…`, `/folie-shop/me`). Il n'est pas cosmétique : le
 * commerce du café est monté à plat (`admin/…`, `shop/…`, `me`), et Nest ne
 * refuse pas deux routes identiques — il sert la première enregistrée et tait
 * l'autre. Sous son préfixe, le bloc ne peut pas en prendre une au café ;
 * `pnpm gate route-collisions` tient le reste de l'API.
 *
 * `FolieShopPurchaseReceiptFeedModule` relie les ports que le stock déclare
 * aux achats qui les implémentent. Chaque sous-contexte s'ajoute aux `children` de l'arbre ci-dessous, comme
 * `PimModule` le fait pour le référentiel.
 */
@Module({
  imports: [
    FolieShopCatalogueModule,
    FolieShopStockModule,
    FolieShopPurchasingModule,
    FolieShopPurchaseReceiptFeedModule,
    RouterModule.register([
      {
        path: "folie-shop",
        children: [FolieShopCatalogueModule, FolieShopStockModule, FolieShopPurchasingModule],
      },
    ]),
  ],
})
export class FolieShopModule {}
