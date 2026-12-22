import { Injectable } from "@nestjs/common";

import { AllergenListFollower } from "../../allergens/channels/followers/allergen-list-follower.js";
import { CatalogReemission } from "./catalog-reemission.js";

/**
 * Le référentiel suit la liste des allergènes : elle nomme ce que la boutique
 * affiche, donc un libellé corrigé réémet toutes les fiches.
 *
 * Les erreurs remontent telles quelles : une famille ou les règles en échec se
 * disent à l'écran ; une fiche en échec est journalisée et n'arrête rien.
 */
@Injectable()
export class AllergenListReemission extends AllergenListFollower {
  constructor(private readonly reemission: CatalogReemission) {
    super();
  }

  async listChanged(): Promise<void> {
    await this.reemission.everything();
  }
}
