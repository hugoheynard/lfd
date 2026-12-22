import { Global, Module } from "@nestjs/common";

import { AccountModule } from "../../../lafoliecoffee/account/account.module.js";
import { CommerceDeliveryAddressPointCorrector } from "../../../lafoliecoffee/account/application/services/commerce-delivery-address-point-corrector.js";
import { CatalogModule } from "../../../lafoliecoffee/catalog/catalog.module.js";
import { CatalogDeliveryColdSkusReader } from "../../../lafoliecoffee/catalog/infrastructure/catalog-delivery-cold-skus.reader.js";
import { CatalogDeliveryProductsReader } from "../../../lafoliecoffee/catalog/infrastructure/catalog-delivery-products.reader.js";
import { OrdersModule } from "../../../lafoliecoffee/orders/orders.module.js";
import { PrismaCommerceDayVersionReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-commerce-day-version.reader.js";
import { PrismaDeliveryOrderStatesReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-order-states.reader.js";
import { PrismaDeliveryNoteNumbersReader } from "../../../lafoliecoffee/delivery-notes/infrastructure/prisma-delivery-note-numbers.reader.js";
import { PrismaDeliveryDeparturesReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-departures.reader.js";
import { PrismaDeliveryOrderLinesReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-order-lines.reader.js";
import { PrismaDeliveryAddressBookReader } from "../../../lafoliecoffee/account/infrastructure/prisma-delivery-address-book.reader.js";
import { PrismaDeliveryDayOrdersReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-day-orders.reader.js";
import { PrismaDeliveryAddressPointsReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-address-points.reader.js";
import { PrismaDeliveryOrdersReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-orders.reader.js";
import { PrismaLooseLoadOrdersReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-loose-load-orders.reader.js";
import { PrismaDeliveryProceduresReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-procedures.reader.js";
import { PrismaDeliveryStepPhotosReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-step-photos.reader.js";
import {
  PrismaTransferOrderContentsReader,
  PrismaTransferOrdersReader,
} from "../../../lafoliecoffee/orders/infrastructure/prisma-transfer-orders.reader.js";
import { CommerceTransferSites } from "../../../lafoliecoffee/orders/application/services/commerce-transfer-sites.service.js";
import { PickupAddressesModule } from "../../../lafoliecoffee/pickup-addresses/pickup-addresses.module.js";
import { PickupDepartureCandidatesReader } from "../../../lafoliecoffee/pickup-addresses/infrastructure/pickup-departure-candidates.reader.js";
import { SiteTransferPlacesReader } from "../../../lafoliecoffee/pickup-addresses/infrastructure/site-transfer-places.reader.js";
import { DeliveryTransferOrderColorsReader } from "../../../lafoliecoffee/orders/infrastructure/delivery-transfer-order-colors.reader.js";
import { DeliveryBinLabelColorsReader } from "../../../lafoliecoffee/orders/infrastructure/delivery-bin-label-colors.reader.js";
import { SiteDeliveryColorsReader } from "../../../lafoliecoffee/sites/infrastructure/site-delivery-colors.reader.js";
import { SiteTransferColorsReader } from "../../../lafoliecoffee/sites/infrastructure/site-transfer-colors.reader.js";
import { SitesModule } from "../../../lafoliecoffee/sites/sites.module.js";
import {
  CommerceDayVersionReader,
  DeliveryAddressPointCorrector,
  DeliveryColorsReader,
  TransferOrderColorsReader,
  TransferSiteColorsReader,
  BinLabelColorsReader,
  DeliveryAddressBookReader,
  DeliveryDayOrdersReader,
  DeliveryAddressPointsReader,
  DeliveryDeparturesReader,
  DeliveryNoteNumbersReader,
  DeliveryOrderLinesReader,
  DeliveryOrdersReader,
  DeliveryOrderStatesReader,
  LooseLoadOrdersReader,
  DeliveryProceduresReader,
  DeliveryColdSkusReader,
  DeliveryProductsReader,
  DeliveryStepPhotosReader,
  DepartureCandidatesReader,
  DepartureSiteReader,
  OrderDeliveryHistoryReader,
  RoadTravelTimeReader,
  TransferOrderContentsReader,
  TransferOrdersReader,
  TransferSitePlacesReader,
  TransferSitesReader,
} from "../../../delivery/channels/commerce/index.js";
import { PrismaOrderDeliveryHistoryReader } from "../../../delivery/infrastructure/prisma-order-delivery-history.reader.js";
import { DeliveryModule } from "../../../delivery/delivery.module.js";
import { RoutedTravelTimeReader } from "../../../delivery/infrastructure/routed-travel-time.reader.js";
import { ResolvedDepartureSiteReader } from "../../../delivery/infrastructure/resolved-departure-site.reader.js";

/**
 * **Le fil de la livraison, relié** — la livraison déclare, le commerce
 * implémente :
 *
 * - `DepartureCandidatesReader` — les points de retrait candidats au départ des
 *   tournées (`preparer-la-tournee.md`, Q9) ;
 * - `DeliveryOrdersReader` — les livraisons attendues d'un jour, et les
 *   commandes composées relues par leur id (lot 3, C4). Il n'a besoin que de
 *   `PrismaService`, global : aucun module du commerce à importer pour lui ;
 * - `DeliveryProductsReader` — le catalogue B2B vendu (SKU et nom), pour la
 *   grille des contenances des bacs (lot 4 bis, v2-2). Son adaptateur vit chez
 *   `catalog/`, qui exporte `ProductCatalogReader` : d'où `CatalogModule` ;
 * - `DeliveryOrderLinesReader` — les lignes d'une commande (SKU, nom figé,
 *   quantité), pour le colisage proposé (lot 4 bis, L4b-C4) ;
 * - `DeliveryDeparturesReader` — ce qui PART d'une commande (départ incomplet
 *   décidé compris), pour la fiche de « Ma tournée » (2026-10-25) ;
 * - `DeliveryProceduresReader` — la procédure de l'adresse d'une commande, lue
 *   vivante pour le livreur (plan « Ma tournée », MT-D5 v2) ;
 * - `DeliveryStepPhotosReader` — la photo d'une étape de cette procédure,
 *   par le chemin de lecture de la route du staff : d'où `AccountModule`,
 *   qui exporte `DeliveryStepPhotoLocator` ;
 * - `CommerceDayVersionReader` — la version de journée du commerce, pour la
 *   version de « ma tournée » (`parcours-du-livreur.md`, PL4) ;
 * - `DeliveryAddressPointsReader` — l'adresse du carnet derrière une commande
 *   livrée, et ses deux points, pour les suggestions de correction
 *   (`gps-y-aller-et-position.md`, §6) ;
 * - `DeliveryAddressBookReader` — le carnet des adresses de livraison entier,
 *   pour l'onglet « Adresses » de Tour manager (2026-11-24) ;
 * - `DeliveryDayOrdersReader` — les livraisons attendues un jour, pour la vue
 *   « Aujourd'hui / Demain » du même onglet (2026-11-25) ;
 * - `DeliveryAddressPointCorrector` — « corrige ce point du carnet » : le
 *   carnet décide et écrit, le commerce journalise. Son adaptateur vit dans
 *   `AccountModule` : `useExisting` ;
 * - `LooseLoadOrdersReader` — les commandes sur stock, qui partent en vrac,
 *   sans bac : « Partir » et l'écran de chargement tiennent leur arrêt pour chargé.
 *
 * Et un fil dans l'AUTRE sens (2026-10-08, DF3) : `OrderDeliveryHistoryReader`
 * — la livraison déclare ET implémente, la comptabilité du commerce lit les
 * arrêts de ses bons pour le dossier de facturation. Et `DepartureSiteReader`
 * (2026-10-13) : le commerce demande quel site est le départ des tournées,
 * pour refuser d'y retirer « Livraison ». Et `RoadTravelTimeReader` (T0,
 * 2026-10-13) : la durée de route d'un transfert interne, calculée par la
 * matrice du bloc — d'où l'import de `DeliveryModule`, qui en garde l'adaptateur.
 * Et le transfert interne (lot T1, 2026-10-13) : `TransferOrdersReader` (les
 * retraits des sites servis par transfert), `TransferSitesReader` (nom, point,
 * mode, heure d'arrivée — `CommerceTransferSites`, exporté par `OrdersModule`)
 * et `TransferOrderContentsReader` (le contenu, pour le manifeste). Et
 * `TransferSitePlacesReader` (2026-10-13) : l'adresse et le point du site,
 * pour « Y aller » et la feuille de route — sans calcul routier.
 *
 * `@Global` pour la raison des autres fils : le consommateur est `delivery/`,
 * qui ne peut pas importer le module qui fournit le port sans dépendre du
 * commerce. Le jeton reste celui du contexte déclarant.
 */
@Global()
@Module({
  imports: [
    PickupAddressesModule,
    CatalogModule,
    AccountModule,
    OrdersModule,
    DeliveryModule,
    SitesModule,
  ],
  providers: [
    { provide: DepartureCandidatesReader, useClass: PickupDepartureCandidatesReader },
    { provide: DeliveryOrdersReader, useClass: PrismaDeliveryOrdersReader },
    { provide: LooseLoadOrdersReader, useClass: PrismaLooseLoadOrdersReader },
    { provide: DeliveryProductsReader, useClass: CatalogDeliveryProductsReader },
    // Le froid par SKU de vente, toutes audiences (L0, 2026-10-29).
    { provide: DeliveryColdSkusReader, useClass: CatalogDeliveryColdSkusReader },
    { provide: DeliveryOrderLinesReader, useClass: PrismaDeliveryOrderLinesReader },
    { provide: DeliveryDeparturesReader, useClass: PrismaDeliveryDeparturesReader },
    // Le numéro du BL de chaque envoi, sur les papiers de tournée (2026-10-26).
    { provide: DeliveryNoteNumbersReader, useClass: PrismaDeliveryNoteNumbersReader },
    { provide: DeliveryProceduresReader, useClass: PrismaDeliveryProceduresReader },
    { provide: DeliveryStepPhotosReader, useClass: PrismaDeliveryStepPhotosReader },
    { provide: DeliveryOrderStatesReader, useClass: PrismaDeliveryOrderStatesReader },
    { provide: CommerceDayVersionReader, useClass: PrismaCommerceDayVersionReader },
    { provide: DeliveryAddressBookReader, useClass: PrismaDeliveryAddressBookReader },
    { provide: DeliveryDayOrdersReader, useClass: PrismaDeliveryDayOrdersReader },
    { provide: DeliveryAddressPointsReader, useClass: PrismaDeliveryAddressPointsReader },
    {
      provide: DeliveryAddressPointCorrector,
      useExisting: CommerceDeliveryAddressPointCorrector,
    },
    { provide: OrderDeliveryHistoryReader, useClass: PrismaOrderDeliveryHistoryReader },
    { provide: DepartureSiteReader, useClass: ResolvedDepartureSiteReader },
    { provide: RoadTravelTimeReader, useExisting: RoutedTravelTimeReader },
    { provide: TransferOrdersReader, useClass: PrismaTransferOrdersReader },
    { provide: TransferOrderContentsReader, useClass: PrismaTransferOrderContentsReader },
    { provide: TransferSitesReader, useExisting: CommerceTransferSites },
    { provide: TransferSitePlacesReader, useClass: SiteTransferPlacesReader },
    { provide: DeliveryColorsReader, useClass: SiteDeliveryColorsReader },
    // La pastille par commande du transfert imprimé (2026-10-22) : la règle du bon.
    { provide: TransferOrderColorsReader, useClass: DeliveryTransferOrderColorsReader },
    // Le carré de l'étiquette de bac imprimée (2026-10-25) : la règle du bon.
    { provide: BinLabelColorsReader, useClass: DeliveryBinLabelColorsReader },
    // Le carré d'un transfert dans le dossier des tournées (2026-10-26).
    { provide: TransferSiteColorsReader, useClass: SiteTransferColorsReader },
  ],
  exports: [
    DepartureCandidatesReader,
    DeliveryOrdersReader,
    LooseLoadOrdersReader,
    DeliveryProductsReader,
    DeliveryColdSkusReader,
    DeliveryOrderLinesReader,
    DeliveryDeparturesReader,
    DeliveryNoteNumbersReader,
    DeliveryProceduresReader,
    DeliveryStepPhotosReader,
    DeliveryOrderStatesReader,
    CommerceDayVersionReader,
    DeliveryAddressBookReader,
    DeliveryDayOrdersReader,
    DeliveryAddressPointsReader,
    DeliveryAddressPointCorrector,
    OrderDeliveryHistoryReader,
    DepartureSiteReader,
    RoadTravelTimeReader,
    TransferOrdersReader,
    TransferOrderContentsReader,
    TransferSitesReader,
    TransferSitePlacesReader,
    DeliveryColorsReader,
    TransferOrderColorsReader,
    BinLabelColorsReader,
    TransferSiteColorsReader,
  ],
})
export class DeliveryFeedModule {}
