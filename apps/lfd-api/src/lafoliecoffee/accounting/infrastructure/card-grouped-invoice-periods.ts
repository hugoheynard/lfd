import type { BillingCycle } from "../domain/services/billing-cycle.js";
import type { InvoicingCalendar } from "../domain/services/invoicing-calendar.js";

/** Une issue `issued` de `card_grouped_invoice_outcome`, réduite à ce que la période demande. */
export interface CardGroupedIssuedRow {
  readonly invoiceId: string;
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly periodClosesAt: Date;
}

/**
 * **La période d'une facture carte regroupée** (`plan-facture-carte-regroupee.md`,
 * § 8.3) : l'issue ne range que la clôture ; le début est la clôture
 * précédente DU PAYEUR sur son calendrier — la même lecture
 * (`payerPeriodOf`) que l'émission, qui a bâti la facture sur cette période.
 * Une entité dont le calendrier manque laisse ses factures sans période.
 */
export function cardGroupedPeriodsOf(
  rows: readonly CardGroupedIssuedRow[],
  calendarOf: (legalEntityId: string) => InvoicingCalendar | undefined,
): ReadonlyMap<string, BillingCycle> {
  return new Map(
    rows.flatMap((row) => {
      const calendar = calendarOf(row.legalEntityId);
      return calendar === undefined
        ? []
        : [
            [
              row.invoiceId,
              calendar.payerPeriodOf(row.payerCompanyId, row.periodClosesAt),
            ] as const,
          ];
    }),
  );
}
