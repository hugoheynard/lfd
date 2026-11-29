import { withPendingProposals } from "../invoice-group-under-lock.js";
import type { InvoiceableOrder, PayerInvoicePlan } from "../monthly-invoicing.js";
import { splitForPeriodQuotes } from "../period-quote-split.js";
import type { PayerCommitmentSheet } from "../public-commitment-blocker.js";
import { frozenOrder } from "./collection-fixtures.js";

/**
 * Une proposition vivante retient la facture comme le pointage
 * (`plan-pointage-avant-facture.md`, § 29) : la marque se pose et s'ôte sous
 * le verrou du groupe, et un groupe retenu n'est pas rangé en devis. Les
 * dates sont des données de bon, jamais comparées à l'horloge.
 */
const PLACED_AT = new Date("2026-09-15T08:00:00.000Z");
const PROPOSED_AT = new Date("2026-09-20T08:00:00.000Z");
const ON_QUOTE: PayerCommitmentSheet = {
  commitmentRequired: true,
  serviceCodeRequired: false,
  timing: "on_period_quote",
};

function order(id: string, pendingSince: Date | null = null): InvoiceableOrder {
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
    ...(pendingSince === null ? {} : { adjustmentPendingSince: pendingSince }),
  };
}

function group(billable: readonly InvoiceableOrder[]): PayerInvoicePlan {
  return {
    payerId: "c_army",
    means: "bank_transfer",
    mandate: null,
    budgetCommitment: null,
    billable,
    unbillable: [],
  };
}

describe("withPendingProposals — la marque relue", () => {
  it("pose la marque des propositions citées, ôte celle des autres", () => {
    const marked = withPendingProposals(
      [order("1"), order("2", PROPOSED_AT)],
      new Map([["1", PROPOSED_AT]]),
    );

    expect(marked.map((o) => o.adjustmentPendingSince ?? null)).toEqual([PROPOSED_AT, null]);
    expect(Object.hasOwn(marked[1] ?? {}, "adjustmentPendingSince")).toBe(false);
  });
});

describe("splitForPeriodQuotes — une proposition vivante d'abord", () => {
  it("un bon retenu par une proposition : le groupe entier reste à émettre, aucun devis", () => {
    const army = group([order("1"), order("2", PROPOSED_AT)]);

    const split = splitForPeriodQuotes([army], new Map([["c_army", ON_QUOTE]]));

    expect(split.toQuote).toEqual([]);
    expect(split.toIssue).toEqual([army]);
  });
});
