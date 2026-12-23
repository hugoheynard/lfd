import type { BasketClientele, RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** De quoi est fait le panier moyen d'une période, comparé à la précédente. */
export class GetBasketReportQuery {
  constructor(
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month: string | undefined,
    /** `null` : toutes les commandes. */
    readonly clientele: BasketClientele | null,
  ) {}
}
