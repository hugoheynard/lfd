import type { RequestedSummaryPeriod } from "./company-order-summary-support.js";

/**
 * Le récapitulatif de commandes choisies, au TABLEUR
 * (`documentation/commandes/boutique/le-recapitulatif-des-commandes.md`) —
 * une LECTURE murée comme le récapitulatif à l'écran. `period` : les bornes du
 * filtre affiché, imprimées telles quelles (§9) — les ids font foi.
 */
export class ExportCompanyOrderSummaryCsvQuery {
  constructor(
    readonly actorUserId: string,
    readonly companyId: string,
    readonly orderIds: readonly string[],
    readonly period: RequestedSummaryPeriod | null = null,
  ) {}
}
