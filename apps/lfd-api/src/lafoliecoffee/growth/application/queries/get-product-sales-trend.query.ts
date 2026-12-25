import type { BasketClientele, BasketGrain } from "@lfd/backoffice-contracts";

/** L'évolution des ventes par famille et par produit, par semaine ou par mois. */
export class GetProductSalesTrendQuery {
  constructor(
    readonly grain: BasketGrain,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null,
  ) {}
}
