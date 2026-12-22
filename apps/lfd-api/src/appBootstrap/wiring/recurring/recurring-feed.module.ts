import { Global, Module } from "@nestjs/common";

import { AccountModule } from "../../../lafoliecoffee/account/account.module.js";
import { AccountBasketBuyerContacts } from "../../../lafoliecoffee/account/infrastructure/account-basket-buyer-contacts.js";
import { AccountBasketBuyerStanding } from "../../../lafoliecoffee/account/infrastructure/account-basket-buyer-standing.js";
import { CatalogBasketArticles } from "../../../lafoliecoffee/catalog/application/catalog-basket-articles.js";
import { CatalogModule } from "../../../lafoliecoffee/catalog/catalog.module.js";
import { FeatureAccessModule } from "../../../lafoliecoffee/feature-access/feature-access.module.js";
import { FeatureAccessPlannerAccess } from "../../../lafoliecoffee/feature-access/infrastructure/feature-access-planner-access.js";
import { CommercePlannedDayClosures } from "../../../lafoliecoffee/order-cutoffs/infrastructure/planned-day-closures.reader.js";
import { OrderCutoffsModule } from "../../../lafoliecoffee/order-cutoffs/order-cutoffs.module.js";
import { OrdersBasketSalesTerms } from "../../../lafoliecoffee/orders/application/services/orders-basket-sales-terms.js";
import { CommercePlannedBasketCheck } from "../../../lafoliecoffee/orders/application/services/commerce-planned-basket-check.js";
import { CommercePlannedColumnPlacement } from "../../../lafoliecoffee/orders/application/services/commerce-planned-column-placement.js";
import { RecurringOccurrencePlacement } from "../../../lafoliecoffee/orders/application/services/recurring-occurrence-placement.js";
import { PrismaCompanyDirectOrders } from "../../../lafoliecoffee/orders/infrastructure/prisma-company-direct-orders.reader.js";
import { OrdersModule } from "../../../lafoliecoffee/orders/orders.module.js";
import { SiteBasketPickupPoints } from "../../../lafoliecoffee/pickup-addresses/infrastructure/site-basket-pickup-points.js";
import { PickupAddressesModule } from "../../../lafoliecoffee/pickup-addresses/pickup-addresses.module.js";
import { ShopFavoritesPlannerFavoriteSkus } from "../../../lafoliecoffee/shop-favorites/infrastructure/shop-favorites-planner-favorite-skus.js";
import { ShopFavoritesModule } from "../../../lafoliecoffee/shop-favorites/shop-favorites.module.js";
import {
  BasketArticles,
  BasketBuyerContacts,
  BasketBuyerStanding,
  BasketPickupPoints,
  BasketSalesTerms,
  CompanyDirectOrders,
  OccurrencePlacement,
  PlannedBasketCheck,
  PlannedDayClosures,
  PlannerAccess,
  PlannedColumnPlacement,
  PlannerFavoriteSkus,
} from "../../../recurring/channels/commerce/index.js";
import { CompanySnapshotModule } from "../../../lafoliecoffee/shared/company-snapshot/company-snapshot.module.js";

/**
 * **Le fil des paniers récurrents, relié** (`commandes/paniers-recurrents/les-paniers-recurrents.md`,
 * § 6.1) : les ports que `recurring/channels/commerce/` déclare, branchés sur
 * leurs implémentations du commerce — la passation d'une échéance, les CGV et
 * ce que dirait la passation d'un panier planifié et sa passation (`orders`), la fermeture générale d'un jour (`order-cutoffs`), les commandes directes d'une société (`orders`), l'acheteur et son adresse (`account`), les articles (`catalog`), les points de
 * retrait (`pickup-addresses`), les favoris de la société (`shop-favorites`),
 * et l'ouverture du planificateur (clé `orderPlanner`, `feature-access`).
 *
 * `@Global` pour la raison des autres fils : `recurring` ne peut pas importer
 * le commerce, et le commerce n'importe de lui que son canal.
 */
@Global()
@Module({
  imports: [
    CompanySnapshotModule,
    OrdersModule,
    AccountModule,
    CatalogModule,
    PickupAddressesModule,
    ShopFavoritesModule,
    FeatureAccessModule,
    OrderCutoffsModule,
  ],
  providers: [
    { provide: OccurrencePlacement, useExisting: RecurringOccurrencePlacement },
    { provide: BasketSalesTerms, useExisting: OrdersBasketSalesTerms },
    { provide: PlannedBasketCheck, useExisting: CommercePlannedBasketCheck },
    { provide: PlannedColumnPlacement, useExisting: CommercePlannedColumnPlacement },
    { provide: PlannedDayClosures, useClass: CommercePlannedDayClosures },
    { provide: CompanyDirectOrders, useClass: PrismaCompanyDirectOrders },
    { provide: BasketBuyerStanding, useClass: AccountBasketBuyerStanding },
    { provide: BasketBuyerContacts, useClass: AccountBasketBuyerContacts },
    { provide: BasketArticles, useClass: CatalogBasketArticles },
    { provide: BasketPickupPoints, useClass: SiteBasketPickupPoints },
    { provide: PlannerFavoriteSkus, useExisting: ShopFavoritesPlannerFavoriteSkus },
    { provide: PlannerAccess, useClass: FeatureAccessPlannerAccess },
  ],
  exports: [
    OccurrencePlacement,
    BasketSalesTerms,
    PlannedBasketCheck,
    PlannedColumnPlacement,
    PlannedDayClosures,
    CompanyDirectOrders,
    BasketBuyerStanding,
    BasketBuyerContacts,
    BasketArticles,
    BasketPickupPoints,
    PlannerFavoriteSkus,
    PlannerAccess,
  ],
})
export class RecurringFeedModule {}
