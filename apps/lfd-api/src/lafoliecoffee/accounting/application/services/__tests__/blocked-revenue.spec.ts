import { InvoiceCollection } from "../../../domain/entities/invoice-collection.js";
import type { BoardClosure } from "../../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../../adjustments/domain/services/closure-board-group.js";
import type { CollectableOrder } from "../../../domain/ports/collection-candidates.reader.js";
import type {
  CollectableInvoice,
  Exclusion,
} from "../../../domain/services/collection-assembly.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { frozenOrder, order } from "../../../domain/services/__tests__/collection-fixtures.js";
import { blockedRevenue, type JudgedCollection } from "../blocked-revenue.js";

/** Les clôtures ne se comparent qu'entre elles : `passed` est posé à la main. */
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");

/** Un bon de 10 € TTC. */
function bon(id: string, overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  return {
    orderId: id,
    orderNumber: id,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-20",
    billedCompanyId: null,
    frozen: frozenOrder(id, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...overrides,
  };
}

function group(
  orders: readonly InvoiceableOrder[],
  overrides: Partial<BoardGroup> = {},
): BoardGroup {
  return {
    payerId: "c_port",
    payerName: "Boulangerie du Port",
    collectionMeans: "sepa_debit",
    mandateReference: null,
    budgetCommitmentNumber: null,
    period: { startsAt: paris("2026-03-01"), closesAt: APRIL },
    orders: orders.map((row) => ({ order: row, billable: true, settledOn: null, gaps: [] })),
    toPointCount: 0,
    verdict: "retained",
    orderBlockers: ["order_unsettled"],
    payerBlockers: [],
    periodQuote: false,
    retainedUntil: null,
    resumedOn: null,
    retainedMessage: null,
    ...overrides,
  };
}

function closure(groups: readonly BoardGroup[], closesAt = APRIL, passed = true): BoardClosure {
  return { closesAt, issuesAt: closesAt, passed, modes: [], groups };
}

function judged(
  exclusions: readonly Exclusion[],
  invoices: readonly CollectableInvoice[] = [],
): JudgedCollection {
  return {
    assembly: { debits: new Map(), exclusions, manualExclusions: [], unmandatedCompanies: [] },
    invoices: new Map(
      invoices.flatMap((invoice) => invoice.orderIds.map((id) => [id, invoice] as const)),
    ),
    follows: [],
    companyNames: new Map([["c_port", "Boulangerie du Port"]]),
  };
}

function invoiceOf(orders: readonly CollectableOrder[], totalCents: number): CollectableInvoice {
  const ids = orders.map((row) => row.orderId);
  return {
    invoiceId: "inv_1",
    number: "FA-LFD-2026-000001",
    totalCents,
    orderIds: ids,
    collectableOrderIds: ids,
    means: "sepa_debit",
  };
}

describe("blockedRevenue — l'argent bloqué, par raison", () => {
  it("une facture retenue à deux clôtures ne compte qu'une fois", () => {
    const kept = bon("o1");
    const view = blockedRevenue([closure([group([kept])]), closure([group([kept])], MAY)], null);

    expect(view).toMatchObject({ notInvoicedCents: 1_000, blockedCents: 1_000, upcomingCents: 0 });
    expect(view.lines).toHaveLength(1);
  });

  it("la fiche incomplète l'emporte sur un bon à solder", () => {
    const blocker = { code: "no_issuer", message: "Aucune société en service." } as const;
    const view = blockedRevenue(
      [closure([group([bon("o1")], { payerBlockers: [blocker] })])],
      null,
    );

    expect(view.lines.map((line) => line.reason)).toEqual(["payer_incomplete"]);
  });

  it("avant la clôture, un bon pas encore soldé n'est pas bloqué ; une fiche incomplète le sera", () => {
    const blocker = { code: "no_issuer", message: "Aucune société en service." } as const;
    const view = blockedRevenue(
      [
        closure(
          [group([bon("o1")]), group([bon("o2")], { payerId: "c_2", payerBlockers: [blocker] })],
          MAY,
          false,
        ),
      ],
      null,
    );

    expect(view).toMatchObject({ blockedCents: 0, upcomingCents: 1_000 });
  });

  it("un bon laissé hors d'une facture partie reste compté, sous sa propre raison", () => {
    const waiting = bon("o2", { settlement: "awaiting_remainder" });
    const leaving = group([bon("o1")], { verdict: "will_leave", orderBlockers: [] });
    const view = blockedRevenue(
      [
        closure([
          {
            ...leaving,
            orders: [
              ...leaving.orders,
              { order: waiting, billable: false, settledOn: null, gaps: [] },
            ],
          },
        ]),
      ],
      null,
    );

    expect(view.lines).toMatchObject([
      { stage: "not_invoiced", reason: "awaiting_remainder", amountCents: 1_000 },
    ]);
  });

  it("une facture sans mandat compte une fois, pour son total figé ; un bon sans facture est à venir", () => {
    const invoiced = [order("c_port"), order("c_port")];
    const later = order("c_port");
    const view = blockedRevenue(
      [],
      judged(
        [...invoiced, later].map((row) => ({ order: row, reason: "no_mandate" as const })),
        [invoiceOf(invoiced, 1_999)],
      ),
    );

    expect(view).toMatchObject({
      notInvoicedCents: 0,
      notCollectableCents: 1_999,
      blockedCents: 1_999,
      upcomingCents: later.totalCents,
      collectionJudged: true,
    });
    expect(view.lines[0]?.clients).toEqual([
      { companyId: "c_port", name: "Boulangerie du Port", amountCents: 1_999 },
    ]);
  });

  it("un bon retenu et sans mandat ne compte que comme non facturé", () => {
    const both = order("c_port");
    const view = blockedRevenue(
      [closure([group([bon(both.orderId)])])],
      judged([{ order: both, reason: "no_mandate" }]),
    );

    expect(view).toMatchObject({ blockedCents: 1_000, notInvoicedCents: 1_000, upcomingCents: 0 });
  });

  it("nos restaurants n'y sont pas, et un prélèvement pas en service se dit", () => {
    const view = blockedRevenue([], judged([{ order: order("c_port"), reason: "in_house_payer" }]));
    expect(view.lines).toEqual([]);
    expect(blockedRevenue([], null).collectionJudged).toBe(false);
  });

  it("une facture libre écartée est de l'argent bloqué ; celle d'un de nos restaurants non", () => {
    const issuedAt = paris("2026-03-12");
    const free = (invoiceId: string, amountCents: number) => ({
      invoiceId,
      number: invoiceId,
      payerId: "c_port",
      issuedAt,
      amountCents,
      collection: InvoiceCollection.await({
        invoiceId,
        invoiceNumber: invoiceId,
        amountCents,
        issuedAt,
      }).toPersistence(),
    });
    const base = judged([]);
    const view = blockedRevenue([], {
      ...base,
      assembly: {
        ...base.assembly,
        manualExclusions: [
          { invoice: free("inv_free", 19_800), reason: "no_mandate" },
          { invoice: free("inv_ours", 5_000), reason: "in_house_payer" },
        ],
      },
    });

    expect(view.notCollectableCents).toBe(19_800);
    expect(view.lines).toMatchObject([
      { stage: "not_collectable", reason: "no_mandate", clients: [{ companyId: "c_port" }] },
    ]);
  });
});
