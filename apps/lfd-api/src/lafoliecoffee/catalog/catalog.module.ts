import { Module } from "@nestjs/common";

import { PricerModule } from "../pricing/pricer.module.js";
import { PricingModule } from "../pricing/pricing.module.js";

import { RetracePricesFromReferentialHandler } from "./application/commands/retrace-prices-from-referential.handler.js";
import { CatalogPriceRetracer } from "./domain/ports/catalog-price-retracer.js";
import { PrismaCatalogPriceRetracer } from "./infrastructure/prisma-catalog-price-retracer.js";
import { SetMaskingHandler } from "./application/commands/set-masking.handler.js";
import { SetOrderAccessHandler } from "./application/commands/set-order-access.handler.js";
import { SetReservedVisibilityHandler } from "./application/commands/set-reserved-visibility.handler.js";
import { ReserveArticleHandler } from "./application/commands/reserve-article.handler.js";
import { ReleaseArticleHandler } from "./application/commands/release-article.handler.js";
import { ListMadeToOrderMarksHandler } from "./application/queries/list-made-to-order-marks.handler.js";
import { GetArticleReservationHandler } from "./application/queries/get-article-reservation.handler.js";
import { ListCompanyReservedArticlesHandler } from "./application/queries/list-company-reserved-articles.handler.js";
import { ArticleAccesses } from "./domain/ports/article-accesses.js";
import { PrismaArticleAccesses } from "./infrastructure/prisma-article-accesses.js";
import { MadeToOrderSettings } from "./domain/ports/made-to-order-settings.js";
import { CatalogReservations } from "./domain/ports/catalog-reservations.js";
import { ReservationCompanies } from "./domain/ports/reservation-companies.js";
import { MadeToOrderAdminReader } from "./domain/ports/made-to-order-admin.reader.js";
import { PrismaMadeToOrderSettings } from "./infrastructure/prisma-made-to-order-settings.js";
import { PrismaCatalogReservations } from "./infrastructure/prisma-catalog-reservations.js";
import { PrismaReservationCompanies } from "./infrastructure/prisma-reservation-companies.js";
import { PrismaMadeToOrderAdminReader } from "./infrastructure/prisma-made-to-order-admin.reader.js";
import { AdminMadeToOrderController } from "./http/admin-made-to-order.controller.js";
import { AdminShelfCacheController } from "./http/admin-shelf-cache.controller.js";
import { SwitchShelfCacheHandler } from "./application/commands/switch-shelf-cache.handler.js";
import { ApproveReviewHandler } from "./application/commands/approve-review.handler.js";
import { SetCatalogFeaturedHandler } from "./application/commands/set-catalog-featured.handler.js";
import { OnProductMediaChangedHandler } from "./application/handlers/on-product-media-changed.handler.js";
import { OnCatalogProductChangedHandler } from "./application/handlers/on-catalog-product-changed.handler.js";
import { OnCatalogCategoryChangedHandler } from "./application/handlers/on-catalog-category-changed.handler.js";
import { OnCatalogRulesChangedHandler } from "./application/handlers/on-catalog-rules-changed.handler.js";
import { OrderLimitsRefresher } from "./application/order-limits-refresher.service.js";
import { CatalogOrderLimits } from "./domain/ports/catalog-order-limits.js";
import { CatalogRulesProjection } from "./domain/ports/catalog-rules.projection.js";
import { PrismaCatalogOrderLimits } from "./infrastructure/prisma-catalog-order-limits.js";
import { PrismaCatalogRulesProjection } from "./infrastructure/prisma-catalog-rules.projection.js";
import { CatalogProductFactsProjection } from "./domain/ports/catalog-product-facts.projection.js";
import { CatalogOptionGroupsProjection } from "./domain/ports/catalog-option-groups.projection.js";
import { OfferedOptionGroupsReader } from "./domain/ports/offered-option-groups.reader.js";
import {
  PrismaCatalogOptionGroupsProjection,
  PrismaOfferedOptionGroupsReader,
  PrismaShelfOptionGroupsReader,
} from "./infrastructure/prisma-catalog-option-groups.js";
import { CatalogFamilyFactsProjection } from "./domain/ports/catalog-family-facts.projection.js";
import { PrismaCatalogProductFactsProjection } from "./infrastructure/prisma-catalog-product-facts.projection.js";
import { PrismaCatalogFamilyFactsProjection } from "./infrastructure/prisma-catalog-family-facts.projection.js";
import { CatalogAdminReader } from "./domain/ports/catalog-admin.reader.js";
import { CatalogCategoryProjection } from "./domain/ports/catalog-category.projection.js";
import { CatalogItemRepository } from "./domain/ports/catalog-item.repository.js";
import { CatalogVisualsProjection } from "./domain/ports/catalog-visuals.projection.js";
import { CanonicalPriceHistoryModule } from "./canonical-price-history.module.js";
import { CategoryNamesReader } from "./domain/ports/category-names.reader.js";
import { PrismaCategoryNamesReader } from "./infrastructure/prisma-category-names.reader.js";
import { CatalogReader } from "./domain/ports/catalog.reader.js";
import { ProductCatalogReader } from "./domain/ports/product-catalog.reader.js";
import { CatalogBackedProductCatalog } from "./infrastructure/catalog-backed-product-catalog.js";
import { PrismaCatalogAdminReader } from "./infrastructure/prisma-catalog-admin.reader.js";
import { PrismaCatalogCategoryProjection } from "./infrastructure/prisma-catalog-category.projection.js";
import { PrismaCatalogItemRepository } from "./infrastructure/prisma-catalog-item.repository.js";
import { PrismaCatalogVisualsProjection } from "./infrastructure/prisma-catalog-visuals.projection.js";
import { PrismaCatalogReader } from "./infrastructure/prisma-catalog.reader.js";
import { AdminCatalogController } from "./http/admin-catalog.controller.js";
import { DayVersionsModule } from "../../platform/day-versions/day-versions.module.js";
import { AdminCatalogScreenController } from "./http/admin-catalog-screen.controller.js";
import { GetCatalogScreenHandler } from "./application/queries/get-catalog-screen.handler.js";
import { GetCatalogScreenRowsHandler } from "./application/queries/get-catalog-screen-rows.handler.js";
import { CatalogScreenReader } from "./domain/ports/catalog-screen.reader.js";
import { PrismaCatalogScreenReader } from "./infrastructure/prisma-catalog-screen.reader.js";
import { CatalogAdminVersionSource } from "./application/catalog-admin-version.source.js";
import { PruneCatalogAdminChangesHandler } from "./application/commands/prune-catalog-admin-changes.handler.js";
import { CatalogAdminChangeVersionReader } from "./domain/ports/catalog-admin-change-version.reader.js";
import { CatalogAdminChangePruner } from "./domain/ports/catalog-admin-change.pruner.js";
import { PrismaCatalogAdminChangeVersionReader } from "./infrastructure/prisma-catalog-admin-change-version.reader.js";
import { PrismaCatalogAdminChangePruner } from "./infrastructure/prisma-catalog-admin-change.pruner.js";
import { ShopCatalogueController } from "./http/shop-catalogue.controller.js";
import {
  MyShopOptionGroupsController,
  ShopOptionGroupsController,
} from "./http/shop-option-groups.controller.js";
import { ReadShopOptionGroupsHandler } from "./application/queries/read-shop-option-groups.handler.js";
import { ShelfOptionGroupsReader } from "./domain/ports/shelf-option-groups.reader.js";
import { ShopFeaturedController } from "./http/shop-featured.controller.js";
import { ReadShopCatalogueHandler } from "./application/queries/read-shop-catalogue.js";
import { ReadShopFeaturedHandler } from "./application/queries/read-shop-featured.handler.js";
import { ReadPublicShopCatalogueHandler } from "./application/queries/read-public-shop-catalogue.handler.js";
import { ReadPublicShopFeaturedHandler } from "./application/queries/read-public-shop-featured.handler.js";
import { SaleOperations } from "./application/sale-operations.service.js";
import { ArticleSaleUnits } from "./application/article-sale-units.service.js";
import { PrismaSaleReferenceUsage } from "./infrastructure/prisma-sale-reference-usage.js";
import { RecognisedShelf } from "./application/recognised-shelf.service.js";
import { ShopCataloguePricing } from "./application/shop-catalogue-pricing.service.js";
import { DeliveryAvailabilityModule } from "../delivery-availability/delivery-availability.module.js";
import { PickupAddressesModule } from "../pickup-addresses/pickup-addresses.module.js";
import { ShopCatalogueOffers } from "./application/shop-catalogue-offers.js";
import { CatalogViewers } from "./application/catalog-viewers.service.js";
import { ReservedArticleGuard } from "./application/reserved-article-guard.service.js";
import { ReservationHoldersReader } from "./domain/ports/reservation-holders.reader.js";
import { PrismaReservationHoldersReader } from "./infrastructure/prisma-reservation-holders.reader.js";
import { ServedCompanyReader } from "./domain/ports/served-company.reader.js";
import { PrismaServedCompanyReader } from "./infrastructure/prisma-served-company.reader.js";
import { ShopOrderCutoffsReader } from "./domain/ports/shop-order-cutoffs.reader.js";
import { OrderCutoffsInForce } from "../order-cutoffs/domain/order-cutoffs-in-force.js";
import { OrderOpeningInForceModule } from "../order-opening/order-opening-in-force.module.js";
import { OrderCutoffsInForceModule } from "../order-cutoffs/order-cutoffs-in-force.module.js";
import { ExportCatalogCsvHandler } from "./application/queries/export-catalog-csv.handler.js";
import { GetCatalogSummaryHandler } from "./application/queries/get-catalog-summary.handler.js";
import { GetPublishedCatalogHandler } from "./application/queries/get-published-catalog.handler.js";
import { PublishedCatalogReader } from "./domain/ports/published-catalog.reader.js";
import { PrismaPublishedCatalogReader } from "./infrastructure/prisma-published-catalog.reader.js";
import { ListCatalogHandler } from "./application/queries/list-catalog.handler.js";
import { CatalogOperationsReader } from "./domain/ports/catalog-operations.reader.js";
import { ReceivedOperationsReader } from "./domain/ports/received-operations.reader.js";
import { CatalogColdReader } from "./domain/ports/catalog-cold.reader.js";
import { WithdrawnShopSkusReader } from "./domain/ports/withdrawn-shop-skus.reader.js";
import { DetachmentOriginReader } from "./domain/ports/detachment-origin.reader.js";
import { PrismaDetachmentOriginReader } from "./infrastructure/prisma-detachment-origin.reader.js";
import { SaleReferenceLineageReader } from "./domain/ports/sale-reference-lineage.reader.js";
import { SaleReferenceSuccessionReader } from "./domain/ports/sale-reference-succession.reader.js";
import { PrismaSaleReferenceLineageReader } from "./infrastructure/prisma-sale-reference-lineage.reader.js";
import { PrismaSaleReferenceSuccessionReader } from "./infrastructure/prisma-sale-reference-succession.reader.js";
import { PrismaWithdrawnShopSkusReader } from "./infrastructure/prisma-withdrawn-shop-skus.reader.js";
import { CatalogPricePerKgReader } from "./domain/ports/catalog-price-per-kg.reader.js";
import { PrismaCatalogOperationsReader } from "./infrastructure/prisma-catalog-operations.reader.js";
import { PrismaReceivedOperationsReader } from "./infrastructure/prisma-received-operations.reader.js";
import { PrismaCatalogColdReader } from "./infrastructure/prisma-catalog-cold.reader.js";
import { PrismaCatalogPricePerKgReader } from "./infrastructure/prisma-catalog-price-per-kg.reader.js";
import { OrderLineClassificationReader } from "../orders/domain/ports/order-line-classification.reader.js";
import { PrismaOrderLineClassificationReader } from "./infrastructure/prisma-order-line-classification.reader.js";
import { PromotionCatalogueReader } from "../promotions/domain/ports/promotion-catalogue.reader.js";
import { CatalogPromotionCatalogueReader } from "./infrastructure/catalog-promotion-catalogue.reader.js";
import { PromotionProPricesReader } from "../promotions/domain/ports/promotion-pro-prices.reader.js";
import { CatalogPromotionProPricesReader } from "./infrastructure/catalog-promotion-pro-prices.reader.js";
import { DefaultSaleReferenceReader } from "./domain/ports/default-sale-reference.reader.js";
import { PrismaDefaultSaleReferenceReader } from "./infrastructure/prisma-default-sale-reference.reader.js";

import { CatalogueSnapshotModule } from "./catalogue-snapshot.module.js";
import { SnapshotCatalogReader } from "./infrastructure/catalogue-snapshot/snapshot-catalog.reader.js";
import { SnapshotCatalogOperationsReader } from "./infrastructure/catalogue-snapshot/snapshot-catalog-operations.reader.js";
import { SnapshotCatalogPricePerKgReader } from "./infrastructure/catalogue-snapshot/snapshot-catalog-price-per-kg.reader.js";
import { SnapshotDefaultSaleReferenceReader } from "./infrastructure/catalogue-snapshot/snapshot-default-sale-reference.reader.js";
import { SnapshotOrderLineClassificationReader } from "./infrastructure/catalogue-snapshot/snapshot-order-line-classification.reader.js";

/**
 * **Le catalogue de la plateforme** : ce que le PIM pousse, plus ce qu'on décide
 * ici (prix B2B, visibilité).
 *
 * Contexte à part entière, avec son agrégat. Toute écriture passe par une
 * méthode nommée de `CatalogItem` — jamais une colonne, jamais une primitive :
 * l'invariant « une décision commerciale survit à un push » vit dans le domaine,
 * pas dans un commentaire d'adaptateur.
 *
 * **Un port par question**, et jamais un port fourre-tout (ISP) — le compte n'est
 * pas la donnée intéressante, la question l'est :
 *
 * - `CatalogReader` sert la boutique (le vendable, prix résolu) ;
 * - `CatalogAdminReader` sert le paramétrage (tout, provenance comprise) ;
 * - `CatalogItemRepository` charge et enregistre des agrégats ;
 * - `CatalogCategoryProjection` tient le miroir des familles — nommé projection
 *   parce qu'aucune règle ne peut refuser d'y écrire ;
 * - `CanonicalPriceHistoryReader` relit le tarif à une date. Il n'a **pas** de
 *   jumeau en écriture : la trace est posée dans la transaction qui sauve
 *   l'article, au seul endroit par lequel les deux chemins de changement passent ;
 * - la boîte de réception, les versions, la parité, la santé et la surcharge
 *   des opérations reçues sont parties en X2 (2026-10-17) : les faits du
 *   référentiel s'appliquent fiche par fiche, et les opérations s'écrivent au
 *   commerce. Leurs tables restent en base.
 */
import { ResupplyOnlyArticlesReader } from "./domain/ports/resupply-only-articles.reader.js";
import { PrismaResupplyOnlyArticlesReader } from "./infrastructure/prisma-resupply-only-articles.reader.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";
@Module({
  // `PricerModule` parce que la vitrine TARIFE depuis le 2026-09-09 : elle
  // servait le canonique, donc une promotion publique n'apparaissait qu'au
  // panier (R22). Elle passe par LA porte du prix, et non par le chargeur —
  // c'est ce qui a fait retirer les entrées par SKU de la porte, qui la
  // faisaient dépendre du catalogue et fermaient le cycle.
  // `OrderCutoffsInForceModule` : la vitrine ne montre la limite d'un article
  // que si elle est plus stricte que la règle générale (§4 de
  // `limites-de-commande/limites-produit.md`, 2026-10-21).
  // `PricingModule` pour les promotions que le rayon mentionne (L10) : il
  // n'importe rien, donc aucun cycle.
  imports: [
    CompanySnapshotModule,
    // Les contenus versionnés : l'écran Catalogue servi depuis l'objet (§ 3.5).
    DayVersionsModule,
    PricerModule,
    PricingModule,
    CanonicalPriceHistoryModule,
    OrderCutoffsInForceModule,
    // Une opération montrée seule aux particuliers.
    OrderOpeningInForceModule,
    CatalogueSnapshotModule,
    // Le rayon ne cite pas un acheminement fermé à la clientèle du lecteur.
    DeliveryAvailabilityModule,
    // … ni un point de retrait que sa clientèle ne peut pas choisir.
    PickupAddressesModule,
  ],
  controllers: [
    AdminCatalogController,
    // L'écran Catalogue lu en une fois (`le-cache-du-back-office.md`, § 4.1).
    AdminCatalogScreenController,
    // Le sur mesure et la réservation (`le-sur-mesure.md`, L1a).
    AdminMadeToOrderController,
    // L'interrupteur du cache des rayons pro (`le-rayon-en-cache.md`).
    AdminShelfCacheController,
    // La vitrine, sans jeton : on visite d'abord, on s'identifie pour régler.
    ShopCatalogueController,
    ShopOptionGroupsController,
    MyShopOptionGroupsController,
    ShopFeaturedController,
  ],
  providers: [
    { provide: CategoryNamesReader, useClass: PrismaCategoryNamesReader },
    SwitchShelfCacheHandler,
    // L'abonné qui projette les visuels d'une fiche sans attendre un push.
    // Il n'importe pas le référentiel : il reçoit un fait du bus.
    OnProductMediaChangedHandler,
    OnCatalogProductChangedHandler,
    OnCatalogCategoryChangedHandler,
    // Les règles globales du référentiel (lot 2b) : rangées, puis descendues.
    OnCatalogRulesChangedHandler,
    OrderLimitsRefresher,
    ListCatalogHandler,
    GetCatalogSummaryHandler,
    GetPublishedCatalogHandler,
    GetCatalogScreenHandler,
    GetCatalogScreenRowsHandler,
    { provide: CatalogScreenReader, useClass: PrismaCatalogScreenReader },
    // Le numéro `catalog-admin` et son balayage (`le-cache-du-back-office.md`, § 4.3).
    CatalogAdminVersionSource,
    PruneCatalogAdminChangesHandler,
    { provide: CatalogAdminChangeVersionReader, useClass: PrismaCatalogAdminChangeVersionReader },
    { provide: CatalogAdminChangePruner, useClass: PrismaCatalogAdminChangePruner },
    ExportCatalogCsvHandler,
    ReadShopCatalogueHandler,
    ReadShopFeaturedHandler,
    ReadPublicShopCatalogueHandler,
    ReadShopOptionGroupsHandler,
    ReadPublicShopFeaturedHandler,
    // 🔴 LA logique de prix de la vitrine, pour les DEUX routes. Exportée plus
    // bas : la route reconnue l'appelle avec un `companyId`, la publique avec
    // `null`, et c'est la seule différence entre elles.
    ShopCataloguePricing,
    ShopCatalogueOffers,
    CatalogViewers,
    // Le rayon reconnu passé par le magasin des rayons pro (C2) ; le magasin
    // lui-même est relié par `appBootstrap/wiring/platform/shop-shelf-cache.module.ts`.
    RecognisedShelf,
    ReservedArticleGuard,
    { provide: ReservationHoldersReader, useClass: PrismaReservationHoldersReader },
    { provide: ServedCompanyReader, useClass: PrismaServedCompanyReader },
    { provide: ShopOrderCutoffsReader, useExisting: OrderCutoffsInForce },
    // Le prix ne se décide plus ici (lot D, 2026-10-15) : il se RETRACE
    // depuis le référentiel, une fois au déploiement.
    RetracePricesFromReferentialHandler,
    { provide: CatalogPriceRetracer, useClass: PrismaCatalogPriceRetracer },
    SetMaskingHandler,
    ApproveReviewHandler,
    SetCatalogFeaturedHandler,
    // Le sur mesure et la réservation (L1a) : réglés ici, lus par le mur au L1b.
    SetOrderAccessHandler,
    SetReservedVisibilityHandler,
    ReserveArticleHandler,
    ReleaseArticleHandler,
    ListMadeToOrderMarksHandler,
    GetArticleReservationHandler,
    ListCompanyReservedArticlesHandler,
    { provide: ArticleAccesses, useClass: PrismaArticleAccesses },
    { provide: MadeToOrderSettings, useClass: PrismaMadeToOrderSettings },
    { provide: CatalogReservations, useClass: PrismaCatalogReservations },
    { provide: ReservationCompanies, useClass: PrismaReservationCompanies },
    { provide: MadeToOrderAdminReader, useClass: PrismaMadeToOrderAdminReader },
    { provide: CatalogItemRepository, useClass: PrismaCatalogItemRepository },
    { provide: CatalogVisualsProjection, useClass: PrismaCatalogVisualsProjection },
    { provide: CatalogProductFactsProjection, useClass: PrismaCatalogProductFactsProjection },
    // Les groupes d'options par SKU (`plan-options-de-commande.md`, G2) : le
    // récepteur du fait de fiche les écrit, la commande les lit filtrés.
    { provide: CatalogOptionGroupsProjection, useClass: PrismaCatalogOptionGroupsProjection },
    { provide: OfferedOptionGroupsReader, useClass: PrismaOfferedOptionGroupsReader },
    // Les écrans qui proposent de choisir lisent tout le miroir, filtré (G4).
    { provide: ShelfOptionGroupsReader, useClass: PrismaShelfOptionGroupsReader },
    { provide: CatalogFamilyFactsProjection, useClass: PrismaCatalogFamilyFactsProjection },
    { provide: CatalogRulesProjection, useClass: PrismaCatalogRulesProjection },
    { provide: CatalogOrderLimits, useClass: PrismaCatalogOrderLimits },
    { provide: CatalogCategoryProjection, useClass: PrismaCatalogCategoryProjection },
    // L'instantané (plan des matériaux du catalogue, M1b puis M2) : dans la
    // portée `withCatalogueSnapshot` (devis, estimation, suggestions, rayon),
    // les lectures A à E et les opérations viennent de la mémoire ; partout
    // ailleurs, de la base.
    PrismaCatalogReader,
    { provide: CatalogReader, useClass: SnapshotCatalogReader },
    { provide: ResupplyOnlyArticlesReader, useClass: PrismaResupplyOnlyArticlesReader },
    // 🔴 **L'autorité de prix du checkout**, ramenée là d'où vient sa donnée le
    // 2026-09-09. Elle vivait dans `OrdersModule`, alors que son unique
    // adaptateur ne fait que TRADUIRE `CatalogReader` — deux ports empilés, dont
    // l'autoritaire logé dans le contexte qui n'en est pas la source. `pricing`
    // importait `orders` neuf fois pour une donnée qui n'y est pas.
    { provide: ProductCatalogReader, useClass: CatalogBackedProductCatalog },
    { provide: CatalogAdminReader, useClass: PrismaCatalogAdminReader },
    { provide: PublishedCatalogReader, useClass: PrismaPublishedCatalogReader },
    // Les opérations datées, deux lecteurs pour deux questions (ISP) :
    // l'éditeur de vitrine voit tout le miroir, les vendeurs du lot 3 ne
    // voient que ce qui s'applique.
    { provide: ReceivedOperationsReader, useClass: PrismaReceivedOperationsReader },
    PrismaCatalogOperationsReader,
    { provide: CatalogOperationsReader, useClass: SnapshotCatalogOperationsReader },
    // Ce que les vendeurs par SKU produit appliquent (lot 3) : la caisse, le
    // devis, les jours proposés, les abonnements.
    SaleOperations,
    // Les articles au poids, que les abonnements, les engagements et le
    // réassort refusent (`vente-au-poids.md`, P3).
    ArticleSaleUnits,
    // Le froid des produits (fil v12, lot 4 bis) : un lecteur à lui, que seul
    // le relais vers la livraison lit.
    { provide: CatalogColdReader, useClass: PrismaCatalogColdReader },
    // Les articles retirés, que les éditeurs de décisions tarifaires nomment
    // dans leur refus (L5 de `les-declinaisons.md`).
    { provide: WithdrawnShopSkusReader, useClass: PrismaWithdrawnShopSkusReader },
    // La filiation d'un article né d'un détachement, que le report d'un prix
    // négocié vérifie (`documentation/pricing/mercuriales/l-avenant-date.md`, § 6).
    { provide: DetachmentOriginReader, useClass: PrismaDetachmentOriginReader },
    // La lignée de détachement, sous laquelle les rapports par article
    // regroupent (`les-declinaisons.md`, L7d-bis).
    { provide: SaleReferenceSuccessionReader, useClass: PrismaSaleReferenceSuccessionReader },
    // La même lignée remontée, que les alertes lisent (L7d-bis).
    { provide: SaleReferenceLineageReader, useClass: PrismaSaleReferenceLineageReader },
    // Le kilo et le défaut des tuiles : de l'instantané dans la portée du
    // rayon (lot M2), de la base partout ailleurs.
    PrismaCatalogPricePerKgReader,
    { provide: CatalogPricePerKgReader, useClass: SnapshotCatalogPricePerKgReader },
    // Le port que la commande DÉCLARE (V4 du plan des exclusions), implémenté
    // ici sur les articles : la table appartient au catalogue.
    PrismaOrderLineClassificationReader,
    { provide: OrderLineClassificationReader, useClass: SnapshotOrderLineClassificationReader },
    // Le port que les promotions DÉCLARENT (plan des promotions, L7) : le
    // catalogue vendable, que le refus de chevauchement compare.
    { provide: PromotionCatalogueReader, useClass: CatalogPromotionCatalogueReader },
    // Le prix pro de chaque article, que l'avertissement des décimales lit (§ 18.7).
    { provide: PromotionProPricesReader, useClass: CatalogPromotionProPricesReader },
    // Ce qui fige l'unité de vente d'une déclinaison : le port est au
    // référentiel, `appBootstrap/` le relie (`saisir-un-prix.md`, § 3).
    PrismaSaleReferenceUsage,
    // Une fiche montrée sous la référence de vente de son défaut (L3).
    PrismaDefaultSaleReferenceReader,
    { provide: DefaultSaleReferenceReader, useClass: SnapshotDefaultSaleReferenceReader },
  ],
  // L'historique sort d'ici parce que l'écran de tarification en a besoin : sa
  // lecture datée doit rendre le tarif de CE jour-là, pas celui d'aujourd'hui.
  exports: [
    // Le numéro de l'écran Catalogue, relié au registre par `appBootstrap/wiring/platform/day-version-sources.module.ts`.
    CatalogAdminVersionSource,
    CatalogReader,
    ResupplyOnlyArticlesReader,
    // Pour la caisse, le tarificateur et la projection : tous trois résolvent un
    // SKU avant de tarifer, et aucun n'a de raison de passer par `orders` pour ça.
    ProductCatalogReader,
    // Pour la commande : les options qu'une ligne peut porter, par clientèle (G2).
    OfferedOptionGroupsReader,
    // Pour la saisie de l'équipe : les options proposées au client (G4).
    ShelfOptionGroupsReader,
    // Pour le relais des produits vers la livraison (lot 4 bis) : le froid.
    CatalogColdReader,
    // Pour la tarification : une décision ne vise pas un article retiré (L5).
    WithdrawnShopSkusReader,
    // Pour la tarification : le report d'un prix négocié suit une filiation.
    DetachmentOriginReader,
    // Pour les habitudes et « vos habituels » : regrouper une lignée (L7d-bis).
    SaleReferenceSuccessionReader,
    // Pour les alertes : une référence détachée hérite de l'historique (L7d-bis).
    SaleReferenceLineageReader,
    // Pour la caisse et le devis : le rangement d'un SKU, que la remise de
    // retrait juge (plan des exclusions, V4).
    OrderLineClassificationReader,
    // Pour les promotions : le refus de chevauchement et les noms de l'écran.
    PromotionCatalogueReader,
    PromotionProPricesReader,
    // Pour `orders/`, qui sert la même vitrine à un client reconnu. Le sens est
    // le seul possible : `OrdersModule` importe déjà `CatalogModule`, et
    // l'inverse serait un cycle — c'est aussi pourquoi la table des rayons est
    // descendue ici.
    ShopCataloguePricing,
    CatalogViewers,
    RecognisedShelf,
    // Pour la liste de la saisie de l'équipe : la société est lue avant le
    // rayon, pour qu'une clé venue de l'URL ne soit jamais rangée sans elle.
    ServedCompanyReader,
    // Pour l'export des ventes : le nom des familles des lignes vendues.
    CategoryNamesReader,
    // Pour la grille de prix (`export-grille-de-prix.md`) : le rayon d'un
    // public se compose comme la vitrine — opérations datées comprises — et
    // porte le prix au kilo saisi, lu À CÔTÉ de la résolution.
    CatalogOperationsReader,
    CatalogPricePerKgReader,
    // Pour les abonnements : le mur des articles réservés, sans tarifer.
    ReservedArticleGuard,
    // Les opérations datées, pour la caisse, le devis, les jours et les
    // abonnements (lot 3 du plan des opérations datées).
    SaleOperations,
    ArticleSaleUnits,
    PrismaSaleReferenceUsage,
    // Pour la vitrine éditoriale : ses tuiles désignent une fiche (L3).
    DefaultSaleReferenceReader,
    CatalogItemRepository,
    // Le MODULE, et non le provider : `CatalogModule` ne le fournit plus depuis
    // que l'historique a son propre module — Nest refuse d'exporter un provider
    // dont il n'est pas le propriétaire, et il le dit au BOOT, pas à la
    // compilation.
    CanonicalPriceHistoryModule,
    // Pour l'éditeur de vitrine : il désigne des rayons et des articles, et
    // les lit par ce port plutôt que par la route du paramétrage, que la
    // communication ne peut pas ouvrir. Son adaptateur n'en garde ni prix ni
    // réglages.
    CatalogAdminReader,
    // Pour les vendeurs du lot 3 (`operationAccess`, D4-D6) : les opérations
    // appliquées et les articles qui ne se vendent que par elles — et pour la
    // vitrine publique, qui éteint une annonce avec son opération (lot 5).
    CatalogOperationsReader,
    // Pour l'éditeur de vitrine (lot 5) : les opérations reçues qu'une annonce
    // peut désigner, et les rayons `op:<key>` qu'il compose.
    ReceivedOperationsReader,
  ],
})
export class CatalogModule {}
