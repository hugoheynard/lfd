import type { BasketClientele, RevenueGrain } from "@lfd/backoffice-contracts";

/** Un produit en barres, par jour, semaine ou mois. */
export class GetProductTrendQuery {
  constructor(
    readonly sku: string,
    readonly grain: RevenueGrain,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null = null,
  ) {}
}
