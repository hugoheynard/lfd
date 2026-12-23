import { Global, Module } from "@nestjs/common";

import { AllergenListFollower } from "../../../allergens/channels/followers/allergen-list-follower.js";
import { AllergenListReemission } from "../../../pim/shared/allergen-list-reemission.js";

/** La liste des allergènes change : le référentiel réémet ses fiches (`CatalogReemission`, global). */
@Global()
@Module({
  providers: [{ provide: AllergenListFollower, useClass: AllergenListReemission }],
  exports: [AllergenListFollower],
})
export class AllergenListFollowerModule {}
