import type { BasketClientele, BasketGrain } from "@lfd/backoffice-contracts";

/** L'évolution du panier moyen, par semaine ou par mois. */
export class GetBasketTrendQuery {
  constructor(
    readonly grain: BasketGrain,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null,
  ) {}
}
