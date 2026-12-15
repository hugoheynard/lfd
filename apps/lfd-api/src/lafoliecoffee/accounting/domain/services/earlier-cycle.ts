import type { BillingCycle } from "./billing-cycle.js";
import { periodLabelOf } from "./invoicing-closures.js";

/** Ce qu'une ligne de lot encaisse, et ses commandes de cycles antérieurs. */
export interface CollectedLine {
  readonly invoiceIds: readonly string[];
  readonly priorOrderCount: number;
}

/** La part d'une ligne qui vient d'un cycle antérieur à celui de son lot. */
export interface EarlierCycle {
  readonly invoicePeriodLabels: readonly string[];
  readonly uninvoicedOrderCount: number;
}

/**
 * **Ce qu'une ligne reprend d'un cycle passé** (Hugo, 2026-12-15) ; `null` :
 * rien. Un lot prélève tout ce qui reste dû : une facture d'une clôture
 * passée, ou une commande d'avant la facture du mois, que ni facture ni
 * pointage ne montrent ailleurs.
 *
 * Une ligne de factures se juge sur la clôture de chacune, jamais sur ses
 * commandes : un bon de la semaine passée, porté par la facture de cette
 * clôture-ci, est de ce cycle.
 */
export function earlierCycleOf(
  line: CollectedLine,
  periods: ReadonlyMap<string, BillingCycle>,
  lotClosesAt: Date,
): EarlierCycle | null {
  if (line.invoiceIds.length === 0) {
    return line.priorOrderCount === 0
      ? null
      : { invoicePeriodLabels: [], uninvoicedOrderCount: line.priorOrderCount };
  }
  const earlier = line.invoiceIds
    .flatMap((id) => periods.get(id) ?? [])
    .filter((period) => period.closesAt.getTime() < lotClosesAt.getTime())
    .sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime());
  return earlier.length === 0
    ? null
    : {
        invoicePeriodLabels: [...new Set(earlier.map(periodLabelOf))],
        uninvoicedOrderCount: 0,
      };
}
