import type { BasketClientele, RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Les ventes par produit d'une période, comparées à la précédente. */
export class GetProductSalesQuery {
  constructor(
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month?: string,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null = null,
  ) {}
}
