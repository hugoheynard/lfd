import type { LegalEntitySubject } from "../events/legal-entity.events.js";
import type { InvoicingCalendar } from "../services/invoicing-calendar.js";

/** Ce que la clôture a donné pour un payeur regroupé. */
export type CardGroupedIssue =
  | { readonly kind: "issued"; readonly payerCompanyId: string; readonly number: string }
  | { readonly kind: "empty"; readonly payerCompanyId: string }
  | { readonly kind: "already_issued"; readonly payerCompanyId: string }
  | { readonly kind: "blocked"; readonly payerCompanyId: string; readonly message: string };

/**
 * **Les factures carte regroupées d'une clôture**
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 3.7) — ce que l'émission de
 * la période appelle après ses factures au compte. Un port : la facture de
 * période se teste sans elles.
 */
export abstract class CardGroupedClosureInvoicing {
  /** Ne lève pas pour un payeur refusé : son issue est rangée et signalée. */
  abstract issueAt(
    legalEntity: LegalEntitySubject,
    calendar: InvoicingCalendar,
    closesAt: Date,
    at: Date,
  ): Promise<readonly CardGroupedIssue[]>;
}
