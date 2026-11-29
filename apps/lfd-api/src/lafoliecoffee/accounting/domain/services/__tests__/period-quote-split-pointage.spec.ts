import type { InvoiceableOrder, PayerInvoicePlan } from "../monthly-invoicing.js";
import { splitForPeriodQuotes } from "../period-quote-split.js";
import type { PayerCommitmentSheet } from "../public-commitment-blocker.js";
import { frozenOrder } from "./collection-fixtures.js";

/**
 * Le pointage passe AVANT le devis (`plan-pointage-avant-facture.md`, § 28,
 * B3) : un groupe dont un bon facturable retient la facture n'est pas rangé
 * en devis — il reste entier sur le chemin de la facture, qui le retient.
 */
const PLACED_AT = new Date("2026-09-15T08:00:00.000Z");
const ON_QUOTE: PayerCommitmentSheet = {
  commitmentRequired: true,
  serviceCodeRequired: false,
  timing: "on_period_quote",
};

function order(id: string, notPointed = false): InvoiceableOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_army",
    placedAt: PLACED_AT,
    receivedOn: "2026-09-16",
    billedCompanyId: null,
    frozen: frozenOrder(`ORD-${id}`, PLACED_AT),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    ...(notPointed ? { notPointed: true } : {}),
  };
}

function group(
  billable: readonly InvoiceableOrder[],
  unbillable: readonly InvoiceableOrder[] = [],
): PayerInvoicePlan {
  return {
    payerId: "c_army",
    means: "bank_transfer",
    mandate: null,
    budgetCommitment: null,
    billable,
    unbillable,
  };
}

const SHEETS = new Map([["c_army", ON_QUOTE]]);

describe("splitForPeriodQuotes — le pointage d'abord", () => {
  it("un bon facturable non pointé : le groupe entier reste à émettre, aucun devis", () => {
    const army = group([order("1"), order("2", true)]);

    const split = splitForPeriodQuotes([army], SHEETS);

    expect(split.toQuote).toEqual([]);
    expect(split.toIssue).toEqual([army]);
  });

  it("tout pointé : le devis est rangé comme aujourd'hui", () => {
    const split = splitForPeriodQuotes([group([order("1")])], SHEETS);

    expect(split.toQuote).toHaveLength(1);
  });

  it("un bon signalé hors facture n'a pas à être pointé pour elle", () => {
    const split = splitForPeriodQuotes([group([order("1")], [order("2", true)])], SHEETS);

    expect(split.toQuote).toHaveLength(1);
  });
});
