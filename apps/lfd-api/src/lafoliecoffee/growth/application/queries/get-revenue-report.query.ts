import type { RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Le chiffre d'affaires d'une période, comparé à la précédente. */
export class GetRevenueReportQuery {
  constructor(
    readonly period: RevenuePeriodKey,
    /** Un mois passé, `AAAA-MM` ; absent, le mois en cours. */
    readonly month?: string,
  ) {}
}
