import type { BasketClientele, RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Les clients d'un produit sur une période du chiffre d'affaires. */
export class GetProductClientsQuery {
  constructor(
    readonly sku: string,
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month?: string,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null = null,
  ) {}
}
