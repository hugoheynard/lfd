import type { RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Le CA pro d'une période par mode de paiement, comparé à la précédente. */
export class GetRevenuePaymentModesQuery {
  constructor(
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month?: string,
  ) {}
}
