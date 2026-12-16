import type { MonthlyInvoiceView, MonthlyPeriodQuoteView } from "@lfd/backoffice-contracts";

import type { BoardClosure } from "../../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../../adjustments/domain/services/closure-board-group.js";
import { frozenOrder } from "../../../domain/services/__tests__/collection-fixtures.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { simulateInvoiceDossier } from "../../../domain/services/invoice-dossier.js";
import { invoicingMomentOf } from "../../../domain/services/invoicing-closures.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import { closureInvoiceRows, type ClosureInvoiceRowsInput } from "../closure-invoice-rows.js";

/**
 * La table des factures d'une clôture, pure. Les jours et les clôtures sont le
 * SUJET : ils ne se comparent qu'entre eux, jamais à l'horloge.
 */
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");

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

describe("closureInvoiceRows — les factures d'une clôture, une ligne par facture", () => {
  it("chiffre une facture à venir sur ses seuls bons facturables, comme l'émission", () => {
    const [kept, left] = [order("ORD-1"), order("ORD-2")];
    const rows = closureInvoiceRows(
      input({
        board: board([
          group({
            orders: [
              { order: kept, settledOn: "2026-03-20", gaps: [], billable: true },
              { order: left, settledOn: "2026-03-20", gaps: ["inconsistent"], billable: false },
            ],
          }),
        ]),
      }),
    );

    const { vat } = simulateInvoiceDossier([kept.frozen]).invoice;
    expect(rows).toEqual([
      expect.objectContaining({
        status: "to_issue",
        orderCount: 1,
        orderIds: [kept.orderId],
        htCents: vat.taxableBaseCents,
        vatCents: vat.vatCents,
        ttcCents: vat.totalCents,
        day: "2026-03-31",
        dayKind: "planned",
        number: null,
      }),
    ]);
  });

  it("n'a pas de ligne pour un groupe repris : ses bons sont sur une facture suivante", () => {
    const rows = closureInvoiceRows(input({ board: board([group({ verdict: "resumed" })], true) }));

    expect(rows).toEqual([]);
  });

  it("dit d'une facture retenue après le passage qu'elle est à émettre avant la clôture suivante", () => {
    const until = invoicingMomentOf(MAY);
    const rows = closureInvoiceRows(
      input({
        board: board(
          [
            group({
              verdict: "retained",
              orderBlockers: ["order_not_pointed"],
              retainedUntil: until,
              retainedMessage: "1 bon(s) ne sont pas pointés : ORD-1.",
            }),
          ],
          true,
        ),
      }),
    );

    expect(rows[0]).toMatchObject({
      status: "retained",
      day: "2026-04-30",
      dayKind: "before",
      orderBlockers: ["order_not_pointed"],
      retainedMessage: "1 bon(s) ne sont pas pointés : ORD-1.",
    });
  });

  it("garde la veille de la clôture pour une facture retenue d'une clôture pas encore passée", () => {
    const rows = closureInvoiceRows(
      input({
        board: board([group({ verdict: "retained", retainedUntil: invoicingMomentOf(MAY) })]),
      }),
    );

    expect(rows[0]).toMatchObject({ status: "retained", day: "2026-03-31", dayKind: "planned" });
  });

  it("met une facture de devis de période à part, et un devis rangé sans HT ni TVA", () => {
    const quote: MonthlyPeriodQuoteView = {
      quoteId: "q_1",
      number: "D-20260401-1",
      version: 2,
      payerCompanyId: "c_mairie",
      payerName: "Commune d'Ici",
      serviceCode: null,
      totalCents: 5_000,
      orderCount: 2,
      createdAt: invoicingMomentOf(APRIL).toISOString(),
    };
    const rows = closureInvoiceRows(
      input({ board: board([group({ periodQuote: true })]), shelvedQuotes: [quote] }),
    );

    expect(rows.map((row) => [row.status, row.htCents, row.number])).toEqual([
      ["quote_shelved", null, "D-20260401-1 · v2"],
      ["period_quote", 0, null],
    ]);
  });

  it("lit les montants figés d'une facture émise, et la range avant celles à venir", () => {
    const rows = closureInvoiceRows(
      input({
        board: board([group()]),
        issued: [ISSUED],
        issuedAmounts: new Map([["inv_1", { htCents: 10_000, vatCents: 2_000, ttcCents: 12_000 }]]),
      }),
    );

    expect(rows.map((row) => row.status)).toEqual(["issued", "to_issue"]);
    expect(rows[0]).toMatchObject({
      number: "FA-LFD-2026-000001",
      day: "2026-03-31",
      dayKind: "issued",
      htCents: 10_000,
      vatCents: 2_000,
      ttcCents: 12_000,
    });
  });

  it("nomme le client par son enseigne et sa raison sociale d'aujourd'hui, la raison figée à défaut", () => {
    const rows = closureInvoiceRows(
      input({
        board: board([group()]),
        issued: [ISSUED],
        issuedAmounts: new Map(),
        names: new Map([["c_port", { tradeName: "Le Port", legalName: "Boulangerie du Port" }]]),
      }),
    );

    expect(rows.map((row) => [row.tradeName, row.legalName, row.ttcCents])).toEqual([
      ["", "Chalet SAS", 12_000],
      ["Le Port", "Boulangerie du Port", 0],
    ]);
  });

  it("recopie la retenue de l'e-mail d'une facture émise ; null pour les lignes à venir (§ 14)", () => {
    const rows = closureInvoiceRows(
      input({ board: board([group()]), issued: [{ ...ISSUED, notice: "send_requested" }] }),
    );

    expect(rows.map((row) => [row.status, row.notice])).toEqual([
      ["issued", "send_requested"],
      ["to_issue", null],
    ]);
  });

  it("dit comment chacune se règle : figé pour une émise, de la période pour une à venir", () => {
    const rows = closureInvoiceRows(
      input({
        issued: [{ ...ISSUED, collectionMeans: "sepa_debit" }],
        board: board([
          group({ collectionMeans: "bank_transfer", budgetCommitmentNumber: "1300012345" }),
        ]),
      }),
    );

    expect(rows.map((row) => [row.payment, row.commitmentNumber])).toEqual([
      [{ means: "sepa_debit", mandateReference: "RUM-1" }, null],
      [{ means: "bank_transfer", mandateReference: null }, "1300012345"],
    ]);
  });

  it("une facture émise sans retenue lue dit null", () => {
    const rows = closureInvoiceRows(input({ issued: [ISSUED] }));

    expect(rows.map((row) => row.notice)).toEqual([null]);
  });
});
