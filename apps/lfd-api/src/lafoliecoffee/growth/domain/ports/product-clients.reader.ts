import type { BasketClientele, ProductClient } from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";

/** Les clients d'un produit, sur le périmètre du CA. */
export abstract class ProductClientsReader {
  /**
   * Le nom de la ligne la plus récente, sinon celui du catalogue servi ;
   * `null` si le SKU n'a ni ligne de commande ni article au catalogue.
   */
  abstract nameOf(sku: string): Promise<string | null>;

  /** Les `limit` premiers clients du produit, HT décroissant. */
  abstract clients(
    sku: string,
    span: DaySpan,
    limit: number,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductClient[]>;
}
