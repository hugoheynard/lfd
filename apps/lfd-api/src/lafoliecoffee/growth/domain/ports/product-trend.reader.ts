import type { BasketClientele } from "@lfd/backoffice-contracts";

import type { ProductDayTally } from "../product-trend/product-trend.js";
import type { DaySpan } from "../revenue/revenue-periods.js";

/** Ce que l'évolution d'un produit lit des lignes de commande, sur le périmètre du CA. */
export abstract class ProductTrendReader {
  /**
   * Le nom de la ligne la plus récente, sinon celui du catalogue servi ;
   * `null` si le SKU n'a ni ligne de commande ni article au catalogue.
   */
  abstract nameOf(sku: string): Promise<string | null>;

  /** Une case par jour de passation ; un jour sans vente est absent. */
  abstract dayTallies(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductDayTally[]>;
}
