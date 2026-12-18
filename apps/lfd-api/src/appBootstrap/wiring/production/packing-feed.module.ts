import { Global, Module } from "@nestjs/common";

import { PrismaPackingDayVersionReader } from "../../../packing/infrastructure/prisma-packing-day-version.reader.js";
import { PrismaDayPackingProgressReader } from "../../../packing/infrastructure/prisma-day-packing-progress.reader.js";
import { BoardOvenWaitingOrdersReader } from "../../../packing/application/board/board-oven-waiting-orders.reader.js";
import { PrismaPackedOrdersReader } from "../../../packing/infrastructure/prisma-packed-orders.reader.js";
import {
  OrderPackingStateReader,
  PackedResuppliesReader,
  PackingRevisionDesk,
  PackingWithdrawalDesk,
  ReserveShopRelease,
  ShortfallDesk,
  ShortfallFreezeDesk,
  ShortfallPreviewReader,
  UndeliveredClosurePreviewReader,
} from "../../../packing/channels/commerce/index.js";
import { PackingUndeliveredClosurePreview } from "../../../packing/application/withdrawal/packing-undelivered-closure-preview.js";
import { PrismaShortfallPreviewReader } from "../../../packing/infrastructure/prisma-shortfall-preview.reader.js";
import { PackingReserveShopRelease } from "../../../packing/application/shop-release/packing-reserve-shop-release.js";
import { PackingSheetRevisionDesk } from "../../../packing/application/revision/packing-sheet-revision.desk.js";
import { PackingSheetWithdrawalDesk } from "../../../packing/application/withdrawal/packing-sheet-withdrawal.desk.js";
import { PackingShortfallDesk } from "../../../packing/application/station/packing-shortfall-desk.js";
import { PackingShortfallFreezeDesk } from "../../../packing/application/station/packing-shortfall-freeze-desk.js";
import { PrismaPackedResuppliesReader } from "../../../packing/infrastructure/prisma-packed-resupplies.reader.js";
import { PrismaOrderPackingStateReader } from "../../../packing/infrastructure/prisma-order-packing-state.reader.js";
import { PackingModule } from "../../../packing/packing.module.js";
import {
  ArrestedPlanHold,
  DayPackingProgressReader,
  InscribedOrderHeaderReader,
  OrderLabelHeadReader,
  OutputCorrectionsReader,
  OvenWaitingOrdersReader,
  PackedOrdersReader,
  PackingDayVersionReader,
  PlannedDestinationsReader,
  QualityHeldOrdersReader,
} from "../../../production/channels/packing/index.js";
import { ChannelQualityHeldOrdersReader } from "../../../production/quality/production-quality.module.js";
import {
  DayInscribedOrderHeaderReader,
  DayPlannedDestinationsReader,
  PrismaArrestedPlanHold,
  PrismaOutputCorrectionsReader,
} from "../../../production/day/production-day.module.js";
import { DayOrderLabelHeadReader } from "../../../production/shared/print/production-print.module.js";
import { ProductionModule } from "../../../production/production.module.js";

/**
 * **Le fil du colisage, relié** (plan `colisage/colisage.md`, K1, K2,
 * K3a ; l'ancien poste et l'ombre retirés en K3c).
 *
 * Les ports, deux sens :
 *
 * - `PackingDayVersionReader` (K2) — la production DÉCLARE, le colisage
 *   implémente : la version du jour au colisage, que la version du fournil
 *   additionne. Même figure que `AttestedHandoversReader`.
 *
 * - `QualityHeldOrdersReader` et `PlannedDestinationsReader` (K3a) — la
 *   production publie ET implémente, le poste servi par le colisage lit.
 * - `PackedOrdersReader` (K3a) — la production DÉCLARE, le colisage
 *   implémente : « cette commande est-elle colisée ? », pour l'état du jour et
 *   le contrôle qualité.
 * - `OvenWaitingOrdersReader` (2026-10-28) — la production DÉCLARE, le
 *   colisage implémente : les commandes qui attendent le four, par SKU, pour
 *   la ligne de la fiche d'atelier (`fournil/la-fiche-d-atelier.md`, §3).
 *
 * - `PackedResuppliesReader` (réassort R3b, 2026-10-21) — le colisage
 *   DÉCLARE ET IMPLÉMENTE, le commerce lit : l'emballé d'un réassort, pour
 *   pré-remplir sa réception (`packing/channels/commerce/`).
 * - `ArrestedPlanHold` (2026-11-02) — la production DÉCLARE ET IMPLÉMENTE,
 *   le colisage appelle : le verrou partagé de la journée, contre la
 *   réouverture (`fournil/arret-du-plan.md`).
 *
 * Les faits, eux, ne passent pas par ici : ils vont par la boîte d'envoi, et
 * les abonnés les trouvent par `@DurableHandler`.
 *
 * `@Global` pour la raison des autres fils : ni `packing/` ni `production/` ne
 * peuvent importer le module de l'autre sans franchir la frontière.
 */
@Global()
@Module({
  imports: [ProductionModule, PackingModule],
  providers: [
    { provide: PackingDayVersionReader, useClass: PrismaPackingDayVersionReader },
    { provide: QualityHeldOrdersReader, useExisting: ChannelQualityHeldOrdersReader },
    { provide: PlannedDestinationsReader, useExisting: DayPlannedDestinationsReader },
    { provide: PackedOrdersReader, useExisting: PrismaPackedOrdersReader },
    { provide: OvenWaitingOrdersReader, useExisting: BoardOvenWaitingOrdersReader },
    // La réouverture d'une journée (2026-10-14) : « le colisage a-t-il
    // commencé ? » — la production déclare, le colisage implémente.
    { provide: DayPackingProgressReader, useClass: PrismaDayPackingProgressReader },
    { provide: PackedResuppliesReader, useExisting: PrismaPackedResuppliesReader },
    // Le départ incomplet (E6b, 2026-10-25) — le colisage déclare ET
    // implémente, le commerce l'appelle dans la transaction de sa décision.
    { provide: ShortfallDesk, useExisting: PackingShortfallDesk },
    // Le bac figé sans fait, pour le départ décidé au comptoir (plan
    // `documentation/commandes/reliquat/reliquat.md`, 2026-11-03).
    { provide: ShortfallFreezeDesk, useExisting: PackingShortfallFreezeDesk },
    // Son aperçu, avant le geste (C1b, 2026-11-03) — lu sans verrou.
    { provide: ShortfallPreviewReader, useExisting: PrismaShortfallPreviewReader },
    // Le retrait d'une commande inscrite (plan A1, 2026-10-25) — le colisage
    // déclare ET implémente, le commerce l'appelle après le guichet du
    // fournil ; la pierre tombale lit l'en-tête que le fournil publie.
    { provide: PackingWithdrawalDesk, useExisting: PackingSheetWithdrawalDesk },
    { provide: OrderPackingStateReader, useExisting: PrismaOrderPackingStateReader },
    // L'aperçu de l'annulation constatée (`le-pointage-et-les-rattrapages.md`) — le colisage déclare ET implémente, le commerce le lit sans verrou.
    { provide: UndeliveredClosurePreviewReader, useExisting: PackingUndeliveredClosurePreview },
    { provide: InscribedOrderHeaderReader, useExisting: DayInscribedOrderHeaderReader },
    // L'étiquette d'un sac (2026-10-25) : l'acheminement et le créneau, titrés
    // par le fournil avec les fonctions de ses papiers.
    { provide: OrderLabelHeadReader, useExisting: DayOrderLabelHeadReader },
    // L'envoi en boutique depuis la réserve (plan A1, lot A1.4) — le colisage
    // déclare ET implémente, le commerce l'appelle dans la transaction du geste.
    { provide: ReserveShopRelease, useExisting: PackingReserveShopRelease },
    // La révision des quantités d'une commande inscrite (plan A2, 2026-10-25) —
    // le colisage déclare ET implémente, le commerce l'appelle après le fournil.
    { provide: PackingRevisionDesk, useExisting: PackingSheetRevisionDesk },
    // Tenir le plan arrêté pendant un geste du colisage (audit du réassort,
    // 2026-11-02) — la production déclare ET implémente, le colisage appelle
    // au début de la transaction de ses gestes, la livraison au chargement et
    // au départ (le module est global : relié une seule fois, ici). Le noyau
    // l'implémente : la même requête, le même verrou partagé, dans la
    // transaction de l'appelant.
    { provide: ArrestedPlanHold, useExisting: PrismaArrestedPlanHold },
    // Les corrections de déclaration d'une journée (
    // `fournil/les-niveaux-de-suivi.md`) — la production déclare ET
    // implémente, le colisage les relit pour corriger sa réserve.
    { provide: OutputCorrectionsReader, useExisting: PrismaOutputCorrectionsReader },
  ],
  exports: [
    PackingDayVersionReader,
    QualityHeldOrdersReader,
    PlannedDestinationsReader,
    PackedOrdersReader,
    OvenWaitingOrdersReader,
    DayPackingProgressReader,
    PackedResuppliesReader,
    ShortfallDesk,
    ShortfallFreezeDesk,
    ShortfallPreviewReader,
    PackingWithdrawalDesk,
    OrderPackingStateReader,
    UndeliveredClosurePreviewReader,
    InscribedOrderHeaderReader,
    OrderLabelHeadReader,
    ReserveShopRelease,
    PackingRevisionDesk,
    ArrestedPlanHold,
    OutputCorrectionsReader,
  ],
})
export class PackingFeedModule {}
