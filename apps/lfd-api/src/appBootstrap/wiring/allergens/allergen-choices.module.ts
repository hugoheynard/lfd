import { Global, Module } from "@nestjs/common";
import { RouterModule } from "@nestjs/core";

import { AllergensModule } from "../../../allergens/allergens.module.js";

/**
 * **La liste des allergènes, donnée à qui la lit.** Le bloc déclare et tient ses
 * lecteurs (`allergens/channels/choices/`) ; le référentiel les injecte sans
 * importer son module. Ré-exportés tels quels : aucun dépôt d'écriture n'en sort.
 *
 * Ses routes gardent le préfixe `pim`, posé ici puisque `PimModule` ne connaît
 * plus le bloc : l'écran du back-office appelle `/pim/allergens`.
 */
@Global()
@Module({
  imports: [AllergensModule, RouterModule.register([{ path: "pim", module: AllergensModule }])],
  exports: [AllergensModule],
})
export class AllergenChoicesModule {}
