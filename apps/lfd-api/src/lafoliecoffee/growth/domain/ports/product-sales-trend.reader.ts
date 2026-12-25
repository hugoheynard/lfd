import type { BasketClientele } from "@lfd/backoffice-contracts";

import type { ProductSpanTally } from "../product-sales/product-sales-trend.js";
import type { DaySpan } from "../revenue/revenue-periods.js";

/** Ce que l'évolution des ventes lit des lignes de commande, sur le périmètre du CA. */
export abstract class ProductSalesTrendReader {
  /** Une case par pas et par produit ; un produit sans vente sur un pas n'y a pas de case. */
  abstract spanTallies(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly ProductSpanTally[]>;
}
