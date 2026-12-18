import { Global, Module } from "@nestjs/common";

import { OrdersModule } from "../../../lafoliecoffee/orders/orders.module.js";
import { SiteRunSheetColorsReader } from "../../../lafoliecoffee/sites/infrastructure/site-run-sheet-colors.reader.js";
import { SitesModule } from "../../../lafoliecoffee/sites/sites.module.js";
import { PrismaDeliveryRunSheetReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-delivery-run-sheet.reader.js";
import { PrismaHandoverQueueReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-handover-queue.reader.js";
import { PrismaHandoverOrderLock } from "../../../lafoliecoffee/orders/infrastructure/prisma-handover-order.lock.js";
import { PrismaHandoverSubjectReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-handover-subject.reader.js";
import {
  DeliveryRunSheetReader,
  HandoverOrderLock,
  HandoverProofReader,
  HandoverQueueReader,
  HandoverSubjectReader,
  OrderHandoverHistoryReader,
  RunSheetColorsReader,
  ShipmentHandoverReader,
} from "../../../handover/channels/commerce/index.js";
import { PrismaHandoverProofReader } from "../../../handover/infrastructure/prisma-handover-proof.reader.js";
import { PrismaShipmentHandoverReader } from "../../../handover/infrastructure/prisma-shipment-handover.reader.js";
import { PrismaOrderHandoverHistoryReader } from "../../../handover/infrastructure/prisma-order-handover-history.reader.js";
import { PrismaAttestedHandoversReader } from "../../../handover/infrastructure/prisma-attested-handovers.reader.js";
import { PrismaOrderCustodyReader } from "../../../handover/infrastructure/prisma-order-custody.reader.js";
import {
  AtelierSheetsReader,
  AttestedHandoversReader,
  OrderCustodyReader,
  QualityHoldsReader,
} from "../../../production/channels/handover/index.js";
import { PrismaAtelierSheetsReader } from "../../../production/day/production-day.module.js";
import { CheckedQualityHoldsReader } from "../../../production/quality/production-quality.module.js";
import { ProductionModule } from "../../../production/production.module.js";

/**
 * **Les deux fils de la remise, reliés.**
 *
 * Ce module est le seul du dossier à brancher un port **dans chaque sens**, et
 * c'est ce qui le rend instructif :
 *
 * - `HandoverSubjectReader`, `HandoverQueueReader` et `DeliveryRunSheetReader`
 *   — la **remise déclare**, le commerce implémente. Le comptoir a besoin de la
 *   commande derrière un jeton, de la file du jour, et la feuille de route des
 *   livraisons ; il ne va lire aucune des trois.
 * - `AttestedHandoversReader` — la **production déclare**, la remise implémente.
 *   Le fournil a besoin de savoir ce qui a été attesté depuis sa clôture ; il ne
 *   va pas le lire non plus. `OrderCustodyReader` (2026-10-01, BQ), même
 *   sens : le fournil demande lesquelles sont parties ou retirées.
 * - `QualityHoldsReader` et `AtelierSheetsReader` — la **production publie ET
 *   implémente**, la remise lit. Le comptoir demande quelles commandes un contrôle retient ; la
 *   réponse est un fait de la production (`le-controle-qualite.md`, D4).
 *
 * - `HandoverProofReader` (2026-10-02) — la **remise publie ET implémente**,
 *   le commerce lit : les preuves de remise à la porte, pour la fiche d'une
 *   commande. Même figure que `QualityHoldsReader`, dans l'autre sens.
 * - `OrderHandoverHistoryReader` (2026-10-08) — même sens : le retrait de
 *   chaque bon, pour le dossier de facturation de la comptabilité (DF3).
 * - `ShipmentHandoverReader` (2026-10-26) — même sens : un envoi de la
 *   commande, quel que soit son rang, est-il retiré ? L'annulation le lit.
 * - `HandoverOrderLock` (2026-10-25) — la remise déclare, le commerce
 *   implémente : la ligne `orders` verrouillée avant d'attester (C3.6).
 * - `RunSheetColorsReader` (2026-10-13, plan du tri et des couleurs, L5) — la
 *   remise déclare, les sites du commerce implémentent : la couleur de
 *   chaque arrêt de la feuille de route.
 *
 * 🔴 Aucun des trois contextes ne connaît les deux autres. C'est la racine de
 * composition qui sait, et elle seule — sans quoi la dépendance reviendrait par
 * l'autre bout et deux blocs se tiendraient l'un l'autre (§3 du `CLAUDE.md`).
 *
 * `@Global` pour la raison des deux autres fils : les consommateurs de ces
 * ports sont `handover/` et `production/`, qui ne peuvent pas importer le module
 * qui les fournit sans devenir dépendants de ceux qui les implémentent. Les
 * jetons restent ceux des contextes déclarants — rien de neuf n'est rendu
 * atteignable.
 */
@Global()
@Module({
  imports: [OrdersModule, ProductionModule, SitesModule],
  providers: [
    { provide: HandoverSubjectReader, useClass: PrismaHandoverSubjectReader },
    { provide: HandoverQueueReader, useClass: PrismaHandoverQueueReader },
    { provide: HandoverOrderLock, useClass: PrismaHandoverOrderLock },
    { provide: AttestedHandoversReader, useClass: PrismaAttestedHandoversReader },
    { provide: QualityHoldsReader, useExisting: CheckedQualityHoldsReader },
    { provide: DeliveryRunSheetReader, useClass: PrismaDeliveryRunSheetReader },
    { provide: AtelierSheetsReader, useExisting: PrismaAtelierSheetsReader },
    { provide: OrderCustodyReader, useClass: PrismaOrderCustodyReader },
    { provide: HandoverProofReader, useClass: PrismaHandoverProofReader },
    { provide: OrderHandoverHistoryReader, useClass: PrismaOrderHandoverHistoryReader },
    { provide: RunSheetColorsReader, useClass: SiteRunSheetColorsReader },
    { provide: ShipmentHandoverReader, useClass: PrismaShipmentHandoverReader },
  ],
  exports: [
    HandoverSubjectReader,
    HandoverQueueReader,
    HandoverOrderLock,
    AttestedHandoversReader,
    QualityHoldsReader,
    DeliveryRunSheetReader,
    AtelierSheetsReader,
    OrderCustodyReader,
    HandoverProofReader,
    OrderHandoverHistoryReader,
    RunSheetColorsReader,
    ShipmentHandoverReader,
  ],
})
export class HandoverFeedModule {}
