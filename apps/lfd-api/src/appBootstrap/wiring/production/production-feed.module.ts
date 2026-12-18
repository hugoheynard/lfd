import { Global, Module } from "@nestjs/common";

import { CatalogModule } from "../../../lafoliecoffee/catalog/catalog.module.js";
import {
  ProductionPlannedDeliveryNotesReader,
  ProductionSpecimenDeliveryNoteReader,
} from "../../../lafoliecoffee/delivery-notes/infrastructure/production-planned-delivery-notes.reader.js";
import { ProductionDeliveryNotesBornReader } from "../../../lafoliecoffee/delivery-notes/infrastructure/production-delivery-notes-born.reader.js";
import { DeliveryNotesModule } from "../../../lafoliecoffee/delivery-notes/delivery-notes.module.js";
import { CatalogSellableArticlesReader } from "../../../lafoliecoffee/catalog/infrastructure/catalog-sellable-articles.reader.js";
import { ProductionPlannedQuantities } from "../../../lafoliecoffee/catalog/infrastructure/production-planned-quantities.js";
import { CatalogProductionArticlesReader } from "../../../lafoliecoffee/catalog/infrastructure/catalog-production-articles.reader.js";
import { ProductionOrderCutoffRulesReader } from "../../../lafoliecoffee/order-cutoffs/infrastructure/production-order-cutoff-rules.reader.js";
import { ProductionResupplyCutoffTimeReader } from "../../../lafoliecoffee/order-cutoffs/infrastructure/production-resupply-cutoff-time.reader.js";
import { OrderCutoffsModule } from "../../../lafoliecoffee/order-cutoffs/order-cutoffs.module.js";
import { OrdersModule } from "../../../lafoliecoffee/orders/orders.module.js";
import { PendingSettlementSweep } from "../../../lafoliecoffee/orders/application/services/pending-settlement-sweep.service.js";
import { DueThresholds } from "../../../lafoliecoffee/orders/application/services/due-thresholds.service.js";
import { SitedDayOrders } from "../../../lafoliecoffee/orders/application/services/sited-day-orders.service.js";
import { PrismaExpectedProductionReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-expected-production.reader.js";
import { ProductionOrderPrintColorsReader } from "../../../lafoliecoffee/orders/infrastructure/production-order-print-colors.reader.js";
import { ProductionCommerceDayVersionReader } from "../../../lafoliecoffee/orders/infrastructure/production-commerce-day-version.reader.js";
import { PrismaPendingOrdersReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-pending-orders.reader.js";
import { PrismaReopenReleasePending } from "../../../lafoliecoffee/orders/infrastructure/prisma-reopen-release-pending.js";
import { ProductionDayResupplies } from "../../../lafoliecoffee/resupply/infrastructure/production-day-resupplies.js";
import { ProductionRangeResupplies } from "../../../lafoliecoffee/resupply/infrastructure/production-range-resupplies.js";
import { ResupplyModule } from "../../../lafoliecoffee/resupply/resupply.module.js";
import { SiteResupplyPrintColorsReader } from "../../../lafoliecoffee/sites/infrastructure/site-resupply-print-colors.reader.js";
import { SitesModule } from "../../../lafoliecoffee/sites/sites.module.js";
import {
  CommerceDayVersionReader,
  DayOrdersReader,
  DayResuppliesReader,
  DeliveryNotesBornReader,
  DueThresholdsReader,
  ExpectedPlannedReader,
  ExpectedProductionReader,
  ExpectedResuppliesReader,
  OrderCutoffRulesReader,
  OrderPrintColorsReader,
  PendingCommerceOrdersReader,
  PendingSettlementSweeper,
  PlannedDeliveryNotesReader,
  ProductionArticlesReader,
  ReopenReleasePending,
  ResupplyCutoffTimeReader,
  ResupplyPrintColorsReader,
  SellableArticlesReader,
  SpecimenDeliveryNoteReader,
} from "../../../production/channels/commerce/index.js";

/**
 * **Le fil du fournil, relié.** Un module dont c'est le seul objet : brancher le
 * port publié par la production sur l'adaptateur fourni par le commerce.
 *
 * La racine de composition est le seul endroit autorisé à connaître les deux côtés à la fois. La matrice
 * interdit à `production` de voir `b2b` — le fournil DÉCLARE ce dont il a
 * besoin, il ne va pas le chercher.
 *
 * ⚠️ Le sens est l'inverse du fil catalogue, et c'est ce qui compte : là-bas le
 * référentiel publie pour la plateforme, ici c'est la production qui publie et
 * le commerce qui se plie. Un contexte qui publie un port ne doit pas connaître
 * ceux qui le branchent, sinon la dépendance revient par l'autre bout.
 *
 * ⚠️ **Le port de la remise n'est plus ici** depuis le 2026-09-10. Il avait le
 * même sens que les deux autres, mais pas le même déclarant : c'est la remise
 * qui publie `HandoverSubjectReader`, pas la production. Les câbler ensemble
 * faisait porter au « fil du fournil » un fil qui ne le traversait pas — cf.
 * `HandoverFeedModule`.
 *
 * `@Global` pour la raison exacte du fil catalogue : le consommateur du port est
 * `production/`, qui ne peut pas importer le module qui le fournit sans devenir
 * dépendant du commerce. Le token reste celui de la production elle-même, donc
 * rien de neuf n'est rendu atteignable.
 */
@Global()
@Module({
  imports: [
    OrdersModule,
    CatalogModule,
    OrderCutoffsModule,
    ResupplyModule,
    SitesModule,
    DeliveryNotesModule,
  ],
  providers: [
    // `useExisting` : l'instance d'`OrdersModule`, qui a les ports des sites
    // (échéance par site, lot T0).
    { provide: DayOrdersReader, useExisting: SitedDayOrders },
    // Le contrepoids du couplage minimal, relié au même endroit : la production
    // demande « qu'est-ce que le commerce n'a pas basculé ? », le commerce seul
    // sait y répondre.
    { provide: PendingCommerceOrdersReader, useClass: PrismaPendingOrdersReader },
    // Le prévisionnel demande des PIÈCES par produit et par jour, là où la
    // clôture demande des commandes : deux questions, deux ports, reliés au
    // même endroit. Les confondre aurait fait porter à la clôture le poids
    // d'une plage, et au planning la connaissance d'un client.
    { provide: ExpectedProductionReader, useClass: PrismaExpectedProductionReader },
    // Le rayon d'un article, pour ranger la fiche d'atelier. Son adaptateur vit
    // chez `catalog/` et non chez `orders/` : c'est là que sont le miroir du
    // catalogue et la seule table famille → rayon.
    // Les articles vendables, pour la page des raccourcis du fournil (plan
    // `fournil/la-fiche-d-atelier.md`, S1) : même miroir, même lieu.
    { provide: SellableArticlesReader, useClass: CatalogSellableArticlesReader },
    // Le produit et le rayon de chaque article, SANS les filtres de vente : les
    // postes du fournil (`documentation/fournil/les-postes-du-fournil.md`, § 3.4). Même miroir.
    { provide: ProductionArticlesReader, useClass: CatalogProductionArticlesReader },
    // Le seul port du canal qui ÉCRIT chez le commerce : la clôture lui demande
    // de trancher les règlements en vol avant de compter (plan d'abandon, B1).
    // `useExisting` : l'instance est celle d'`OrdersModule`, qui a ses ports.
    { provide: PendingSettlementSweeper, useExisting: PendingSettlementSweep },
    // Le compte à rebours par échéance (vagues, V0) : l'échéance et les marges
    // sont au commerce, la production ne reçoit que des seuils.
    { provide: DueThresholdsReader, useExisting: DueThresholds },
    // L'heure limite générale, qui déclenche l'arrêt automatique du plan
    // (2026-10-21, `arret-du-plan.md` §5) : la règle est au commerce.
    { provide: OrderCutoffRulesReader, useClass: ProductionOrderCutoffRulesReader },
    // Le réassort au plan figé (lot R3a, 2026-10-21) : l'heure du réassort,
    // qui repousse l'arrêt, et les réassorts « pour demain » que l'arrêt fige.
    // Un canal à part des commandes : jamais mêlés à `ProducibleOrder`.
    { provide: ResupplyCutoffTimeReader, useClass: ProductionResupplyCutoffTimeReader },
    { provide: DayResuppliesReader, useExisting: ProductionDayResupplies },
    // Le prévisionnel compte les réassorts pour demain, à part (lot R3d).
    { provide: ExpectedResuppliesReader, useExisting: ProductionRangeResupplies },
    // La couche « planifié, non commandé » : le commerce lit les brouillons au
    // bloc des paniers par son canal, et les nomme par le miroir du catalogue.
    { provide: ExpectedPlannedReader, useClass: ProductionPlannedQuantities },
    // La pastille par commande des papiers du fournil (2026-10-22) : la
    // couleur lue au tirage, par la règle du bon de commande.
    { provide: OrderPrintColorsReader, useClass: ProductionOrderPrintColorsReader },
    // La teinte de réassort du site qui le reçoit (décisions du soir, 2026-10-22).
    { provide: ResupplyPrintColorsReader, useClass: SiteResupplyPrintColorsReader },
    // Le BL de transport joint à chaque bon du dossier du jour (Hugo,
    // 2026-10-25) : `useExisting`, l'instance de `DeliveryNotesModule`, qui a
    // ses ports de lecture.
    { provide: PlannedDeliveryNotesReader, useExisting: ProductionPlannedDeliveryNotesReader },
    { provide: SpecimenDeliveryNoteReader, useExisting: ProductionSpecimenDeliveryNoteReader },
    // Avant d'envoyer le dossier à l'arrêt, le fournil demande quels BL ne sont
    // pas encore nés (décidé par Hugo le 2026-11-25 : tous les BL, toujours).
    { provide: DeliveryNotesBornReader, useExisting: ProductionDeliveryNotesBornReader },
    // La version de la journée au commerce, gardée par chaque impression
    // provisoire du dossier : « la journée a changé depuis #N ». Un port du
    // fournil à lui (ISP), même requête que celui de la livraison.
    { provide: CommerceDayVersionReader, useClass: ProductionCommerceDayVersionReader },
    // Après une réouverture, l'arrêt attend que le commerce ait remis les
    // commandes de l'arrêt défait (`les-versions-du-plan.md`) :
    // même condition que la remise.
    { provide: ReopenReleasePending, useClass: PrismaReopenReleasePending },
  ],
  exports: [
    CommerceDayVersionReader,
    DayOrdersReader,
    DayResuppliesReader,
    DeliveryNotesBornReader,
    DueThresholdsReader,
    ExpectedPlannedReader,
    ExpectedProductionReader,
    ExpectedResuppliesReader,
    OrderCutoffRulesReader,
    OrderPrintColorsReader,
    PendingCommerceOrdersReader,
    PendingSettlementSweeper,
    PlannedDeliveryNotesReader,
    ProductionArticlesReader,
    ReopenReleasePending,
    ResupplyCutoffTimeReader,
    ResupplyPrintColorsReader,
    SellableArticlesReader,
    SpecimenDeliveryNoteReader,
  ],
})
export class ProductionFeedModule {}
