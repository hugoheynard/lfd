import type {
  InvoiceRecapCycleView,
  InvoiceRecapPaymentMeans,
  InvoiceRecapRowView,
  InvoiceRecapSettlement,
  InvoiceRecapUnpaidReason,
} from "@lfd/contracts";

import type { Invoice } from "../domain/entities/invoice.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
  type InvoicePaymentMeans,
} from "../domain/entities/invoice.types.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import { periodLabelOf } from "../domain/services/invoicing-closures.js";

/** `AAAA-MM` → le premier jour du mois et celui du mois suivant (`AAAA-MM-JJ`). */
export function monthBounds(month: string): { readonly fromDay: string; readonly toDay: string } {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    fromDay: `${month}-01`,
    toDay: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

const MEANS_BY_CODE: Readonly<Record<InvoicePaymentMeans["code"], InvoiceRecapPaymentMeans>> = {
  [SEPA_DIRECT_DEBIT]: "sepa_debit",
  [BANK_CARD]: "card",
  [SEPA_CREDIT_TRANSFER]: "bank_transfer",
};

/** Ce que l'on sait du règlement d'une pièce, hors d'elle-même. */
export interface RecapSettlementFacts {
  /** Un rejet bancaire non résolu sur sa ligne de prélèvement. */
  readonly unresolvedReturn: boolean;
  /** Au virement et pas encore réglée : `true` si échue, `false` sinon ; `null` hors liste. */
  readonly unpaidTransferOverdue: boolean | null;
}

/** Réglée sauf signal contraire. */
export function settlementOf(
  isCreditNote: boolean,
  facts: RecapSettlementFacts,
): {
  readonly settlement: InvoiceRecapSettlement;
  readonly unpaidReason: InvoiceRecapUnpaidReason | null;
} {
  if (isCreditNote) {
    return { settlement: "not_applicable", unpaidReason: null };
  }
  if (facts.unresolvedReturn) {
    return { settlement: "unpaid", unpaidReason: "bank_return" };
  }
  if (facts.unpaidTransferOverdue === true) {
    return { settlement: "unpaid", unpaidReason: "transfer_overdue" };
  }
  if (facts.unpaidTransferOverdue === false) {
    return { settlement: "awaiting", unpaidReason: null };
  }
  return { settlement: "paid", unpaidReason: null };
}

/** Les totaux de la page : le net facturé, et ce qui est dit impayé. */
export function recapTotalsOf(rows: readonly InvoiceRecapRowView[]): {
  readonly netTtcCents: number;
  readonly unpaidTtcCents: number;
} {
  return rows.reduce(
    (totals, row) => ({
      netTtcCents:
        totals.netTtcCents + (row.kind === "credit_note" ? -row.totalTtcCents : row.totalTtcCents),
      unpaidTtcCents: totals.unpaidTtcCents + (row.settlement === "unpaid" ? row.totalTtcCents : 0),
    }),
    { netTtcCents: 0, unpaidTtcCents: 0 },
  );
}

/** Une ligne du récapitulatif. */
export function recapRowOf(
  invoice: Invoice,
  tradeName: string | null,
  period: BillingCycle | null,
  cycle: InvoiceRecapCycleView | null,
  facts: RecapSettlementFacts,
): InvoiceRecapRowView {
  const state = invoice.toState();
  return {
    invoiceId: state.id,
    number: state.number,
    kind: invoice.isCreditNote ? "credit_note" : "invoice",
    clientName: tradeName,
    legalName: `${state.buyer.name} ${state.buyer.legalForm}`.trim(),
    issuedOn: state.issuedOn,
    periodLabel: period === null ? null : periodLabelOf(period),
    totalTtcCents: state.vat.totalCents,
    paymentMeans: state.paymentMeans === null ? "none" : MEANS_BY_CODE[state.paymentMeans.code],
    cycle,
    ...settlementOf(invoice.isCreditNote, facts),
    documentAvailable: state.documentKey !== null,
  };
}
