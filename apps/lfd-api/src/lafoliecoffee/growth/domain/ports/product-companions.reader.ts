import type { BasketClientele, ProductCompanion } from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";

/** Les commandes d'une fenêtre, et celles d'entre elles qui portent le produit. */
export interface CompanionOrders {
  readonly allOrders: number;
  readonly productOrders: number;
}

/** Ce qui s'achète avec un produit, sur le périmètre du CA. */
export abstract class ProductCompanionsReader {
  /** `null` si le SKU n'a ni ligne de commande ni article au catalogue. */
  abstract nameOf(sku: string): Promise<string | null>;

  abstract orders(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
  ): Promise<CompanionOrders>;

  /** Les `limit` articles le plus souvent dans les mêmes commandes, le produit exclu. */
  abstract companions(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
    limit: number,
  ): Promise<readonly ProductCompanion[]>;
}
