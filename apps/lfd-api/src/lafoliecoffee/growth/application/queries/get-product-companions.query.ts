import type { BasketClientele, RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Ce qui s'achète avec un produit sur une période du chiffre d'affaires. */
export class GetProductCompanionsQuery {
  constructor(
    readonly sku: string,
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month?: string,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null = null,
  ) {}
}
