import { Global, Module } from "@nestjs/common";

import {
  PrismaClosedPlansReader,
  PrismaCurrentArrestHold,
  PrismaInscribedOrdersReader,
  PrismaOrderInscriptionReader,
  ProductionOrderRevisionDesk,
  ProductionOrderWithdrawalDesk,
} from "../../../production/day/production-day.module.js";
import {
  ManualPlanAwaitingArrestReader,
  ProductionPlanAdmissionDesk,
} from "../../../production/plan/production-plan.module.js";
import { ProductionLaunchedResupplies } from "../../../production/resupply/production-resupply.module.js";
import {
  ClosedPlansReader,
  CurrentArrestHold,
  InscribedOrdersReader,
  LaunchedResupplies,
  OrderInscriptionReader,
  OrderRevisionDesk,
  OrderWithdrawalDesk,
  PlanAdmissionDesk,
  PlanAwaitingArrestReader,
} from "../../../production/channels/commerce/index.js";
import { ProductionModule } from "../../../production/production.module.js";

/**
 * **Les guichets que le fournil tient POUR le commerce, reliés** (doc
 * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.4, 2026-10-12).
 *
 * L'autre sens de `ProductionFeedModule` : là, le fournil déclare et le
 * commerce implémente ; ici, le fournil déclare ET implémente, et le commerce
 * appelle — retirer une commande de la journée sous son verrou, et dire si
 * elle est inscrite. Même figure que les lecteurs que le retrait sert à la
 * comptabilité (`HandoverFeedModule`).
 *
 * Un module à part plutôt qu'une ligne de plus dans `ProductionFeedModule` :
 * celui-ci importe le commerce, et y importer aussi la production ferait du
 * même module les deux bouts du fil.
 *
 * `@Global` pour la raison des autres fils : `b2b/` ne peut pas importer le
 * module du fournil sans franchir la frontière.
 */
@Global()
@Module({
  imports: [ProductionModule],
  providers: [
    { provide: OrderWithdrawalDesk, useExisting: ProductionOrderWithdrawalDesk },
    // La modification d'une commande (plan de modification, §9.1, 2026-10-23) :
    // la révision est notée sous le verrou de chaque journée qu'elle touche.
    { provide: OrderRevisionDesk, useExisting: ProductionOrderRevisionDesk },
    { provide: OrderInscriptionReader, useExisting: PrismaOrderInscriptionReader },
    // La liste staff éteint le badge « hors plan » d'une commande déjà inscrite.
    { provide: InscribedOrdersReader, useExisting: PrismaInscribedOrdersReader },
    // L'arrêt du plan comme limite (lot O3, 2026-10-14) : la boutique lit les
    // journées arrêtées, la passation s'y admet sous le verrou de la journée.
    { provide: ClosedPlansReader, useExisting: PrismaClosedPlansReader },
    { provide: PlanAdmissionDesk, useExisting: ProductionPlanAdmissionDesk },
    // Le mode manuel : la saisie de l'équipe entre au plan tant qu'il attend.
    { provide: PlanAwaitingArrestReader, useExisting: ManualPlanAwaitingArrestReader },
    // L'annulation d'un réassort « au plus tôt » demande, sous le même
    // verrou, s'il est lancé (R4a) : le fournil répond, le commerce refuse.
    { provide: LaunchedResupplies, useExisting: ProductionLaunchedResupplies },
    // Le commerce ne confirme les commandes d'un arrêt que s'il est toujours
    // celui de la journée, sous le verrou partagé (plan des versions, § 5).
    { provide: CurrentArrestHold, useExisting: PrismaCurrentArrestHold },
  ],
  exports: [
    OrderWithdrawalDesk,
    OrderRevisionDesk,
    OrderInscriptionReader,
    InscribedOrdersReader,
    ClosedPlansReader,
    PlanAdmissionDesk,
    PlanAwaitingArrestReader,
    LaunchedResupplies,
    CurrentArrestHold,
  ],
})
export class ProductionDeskFeedModule {}
