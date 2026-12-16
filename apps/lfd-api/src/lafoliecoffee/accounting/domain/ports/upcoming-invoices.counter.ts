import type { InvoicingCalendar } from "../services/invoicing-calendar.js";

/** Les factures à venir d'une clôture : celles qui partiront, celles qu'un manque retient. */
export interface UpcomingInvoices {
  readonly toIssue: number;
  readonly retained: number;
  /** Les commandes des factures qui partiront. */
  readonly ordersToIssue?: number;
}

/**
 * **Combien de factures partiront à une clôture** (`plan-page-procedure-de-prelevement.md`,
 * § 13) — le badge de l'onglet « Factures » et le bouton « Émettre ».
 */
export abstract class UpcomingInvoicesCounter {
  abstract count(
    legalEntityId: string,
    calendar: InvoicingCalendar,
    closesAt: Date,
  ): Promise<UpcomingInvoices>;
}
