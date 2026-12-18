import { Global, Module } from "@nestjs/common";

import { AttestingHandoverAdjustmentDesk } from "../../../handover/application/services/attesting-handover-adjustment.desk.js";
import { HandoverAdjustmentDesk } from "../../../handover/channels/commerce/index.js";
import { HandoverModule } from "../../../handover/handover.module.js";

/**
 * **Le rattrapage d'un retrait, relié**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : le retrait déclare ET implémente `HandoverAdjustmentDesk`, la
 * comptabilité l'appelle dans l'unité de travail de sa trace.
 *
 * L'adaptateur vit dans `HandoverModule`, qui a ses ports : d'où l'import, et
 * `useExisting`. `@Global` pour la raison des autres fils : le consommateur
 * est `lafoliecoffee/`, qui ne peut pas importer le retrait.
 */
@Global()
@Module({
  imports: [HandoverModule],
  providers: [{ provide: HandoverAdjustmentDesk, useExisting: AttestingHandoverAdjustmentDesk }],
  exports: [HandoverAdjustmentDesk],
})
export class CommerceHandoverAdjustmentModule {}
