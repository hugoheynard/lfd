import type { RevenuePeriodKey } from "@lfd/backoffice-contracts";

/** Le chiffre d'affaires d'une période, comparé à la précédente. */
export class GetRevenueReportQuery {
  constructor(readonly period: RevenuePeriodKey) {}
}
