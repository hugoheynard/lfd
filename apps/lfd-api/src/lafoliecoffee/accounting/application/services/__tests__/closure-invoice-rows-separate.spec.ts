import type { MonthlyInvoiceView } from "@lfd/backoffice-contracts";

import type { BoardClosure } from "../../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../../adjustments/domain/services/closure-board-group.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { invoicingMomentOf } from "../../../domain/services/invoicing-closures.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import { closureInvoiceRows, type ClosureInvoiceRowsInput } from "../closure-invoice-rows.js";

/** Les lignes des factures à part : clés distinctes, commande nommée. Jours comparés entre eux. */
const APRIL = paris("2026-04-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");
const APART = { orderId: "o_apart", orderNumber: "ORD-9" };

function order(orderNumber: string): InvoiceableOrder {
  return {
    orderId: `id_${orderNumber}`,
    orderNumber,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-20",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
  };
}

function group(overrides: Partial<BoardGroup> = {}): BoardGroup {
  return {
    payerId: "c_port",
    payerName: "Boulangerie du Port SARL",
    collectionMeans: "sepa_debit",
    mandateReference: null,
    budgetCommitmentNumber: null,
    period: { startsAt: paris("2026-03-01"), closesAt: APRIL },
    orders: [],
    toPointCount: 0,
    verdict: "will_leave",
    orderBlockers: [],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: null,
    retainedMessage: null,
    ...overrides,
  };
}

function board(groups: readonly BoardGroup[], passed = false): BoardClosure {
  return { closesAt: APRIL, issuesAt: invoicingMomentOf(APRIL), passed, modes: [], groups };
}

function input(overrides: Partial<ClosureInvoiceRowsInput> = {}): ClosureInvoiceRowsInput {
  return {
    closesAt: APRIL,
    board: undefined,
    issued: [],
    issuedAmounts: new Map(),
    shelvedQuotes: [],
    names: new Map(),
    ...overrides,
  };
}

const ISSUED: MonthlyInvoiceView = {
  invoiceId: "inv_1",
  number: "FA-LFD-2026-000001",
  payerCompanyId: "c_chalet",
  payerName: "Chalet SAS",
  issuedOn: "2026-03-31",
  dueOn: "2026-04-10",
  totalCents: 12_000,
  orderCount: 3,
  mandateReference: "RUM-1",
  unbillableOrders: [],
};

describe("closureInvoiceRows — les commandes à part", () => {
  it("à venir : chaque facture du même client a sa clé, et la sienne nomme la commande", () => {
    const row = (orderNumber: string) => ({
      order: order(orderNumber),
      settledOn: "2026-03-20",
      gaps: [],
      billable: true,
    });
    const rows = closureInvoiceRows(
      input({
        board: board([
          group({ orders: [row("ORD-1")] }),
          group({ orders: [row("ORD-9")], separateOrder: APART }),
          group({
            orders: [row("ORD-8")],
            separateOrder: { orderId: "o_8", orderNumber: "ORD-8" },
          }),
        ]),
      }),
    );

    expect(new Map(rows.map((line) => [line.key, line.separateOrder]))).toEqual(
      new Map([
        ["upcoming:c_port::", undefined],
        ["upcoming:c_port:::o_apart", APART],
        ["upcoming:c_port:::o_8", { orderId: "o_8", orderNumber: "ORD-8" }],
      ]),
    );
  });

  it("émise : la ligne nomme aussi la commande à part", () => {
    const rows = closureInvoiceRows(
      input({ issued: [ISSUED, { ...ISSUED, invoiceId: "inv_2", separateOrder: APART }] }),
    );

    expect(rows.map((line) => [line.key, line.separateOrder])).toEqual([
      ["issued:inv_1", undefined],
      ["issued:inv_2", APART],
    ]);
  });
});
