import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import {
  defaultModes,
  paris,
} from "../../../../domain/services/__tests__/billing-mode-fixtures.js";
import { InvoicingCalendar } from "../../../../domain/services/invoicing-calendar.js";
import { invoicingMomentOf } from "../../../../domain/services/invoicing-closures.js";
import type { InvoiceableOrder } from "../../../../domain/services/monthly-invoicing.js";
import type { ClosureOrder, ClosureOutcome } from "../../ports/closure-board.reader.js";
import { closureBoard, type BoardFacts, type ClosureContext } from "../closure-board.js";

/**
 * La vue par clôture, pure. Les jours et les clôtures sont le SUJET : ils ne
 * se comparent qu'entre eux, et `now` est posé par rapport à eux.
 */
const MARCH = paris("2026-03-01");
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");

let seq = 0;
function row(
  companyId: string,
  settledOn: string | null,
  overrides: Partial<InvoiceableOrder> = {},
): ClosureOrder {
  seq += 1;
  const orderNumber = `ORD-${String(seq)}`;
  return {
    settledOn,
    order: {
      orderId: `o${String(seq)}`,
      orderNumber,
      companyId,
      placedAt: PLACED,
      receivedOn: settledOn ?? "2026-03-20",
      billedCompanyId: null,
      frozen: frozenOrder(orderNumber, PLACED),
      deliveryNoteNumbers: [],
      budgetCommitment: null,
      notPointed: false,
      adjustmentPendingSince: null,
      ...overrides,
    },
  };
}

function context(): ClosureContext {
  return {
    legalEntityId: "le_1",
    follows: [],
    mandates: [],
    collectionForms: new Map(),
    collectionMeansOf: () => "sepa_debit",
    commitmentRequirements: new Map(),
    names: new Map([["c_port", "Boulangerie du Port"]]),
  };
}

function facts(overrides: Partial<BoardFacts> = {}): BoardFacts {
  return {
    calendar: InvoicingCalendar.of(defaultModes(), []),
    orders: [],
    follows: [],
    progress: { floorDay: "2026-02-01", lastRunClosure: null },
    outcomes: [],
    unpointed: new Set(),
    pendingProposals: new Map(),
    openStops: new Set(),
    contextAt: context,
    payerBlockers: () => [],
    now: new Date(invoicingMomentOf(APRIL).getTime() - 86_400_000),
    ...overrides,
  };
}

function blocked(closesAt: Date, payerId = "c_port"): ClosureOutcome {
  return {
    closesAt,
    payerId,
    payerName: "Boulangerie du Port",
    mandateId: null,
    budgetCommitment: null,
    outcome: "blocked",
    message: "1 bon(s) ne sont pas pointés : ORD-1.",
    recordedAt: invoicingMomentOf(closesAt),
  };
}

describe("closureBoard — la vue par clôture", () => {
  it("range chaque bon à la clôture dont la facture le prendra", () => {
    const [march, april] = [row("c_port", "2026-03-10"), row("c_port", "2026-04-10")];

    const [april1, may1] = closureBoard(facts({ orders: [march, april] }), [APRIL, MAY]);

    expect(april1?.groups.map((group) => group.orders.map((o) => o.order.orderId))).toEqual([
      [march.order.orderId],
    ]);
    expect(may1?.groups.map((group) => group.orders.map((o) => o.order.orderId))).toEqual([
      [april.order.orderId],
    ]);
    expect(april1).toMatchObject({ passed: false, modes: ["monthly"] });
  });

  it("une facture dont un bon n'est pas pointé est retenue, avec sa date limite", () => {
    const [pointed, unpointed] = [row("c_port", "2026-03-10"), row("c_port", "2026-03-12")];

    const [closure] = closureBoard(
      facts({ orders: [pointed, unpointed], unpointed: new Set([unpointed.order.orderId]) }),
      [APRIL],
    );

    expect(closure?.groups).toEqual([
      expect.objectContaining({
        payerId: "c_port",
        payerName: "Boulangerie du Port",
        verdict: "retained",
        toPointCount: 1,
        orderBlockers: ["order_not_pointed"],
        retainedUntil: invoicingMomentOf(MAY),
      }),
    ]);
  });

  it("sans rien qui retienne : elle partira, sans date limite", () => {
    const [closure] = closureBoard(facts({ orders: [row("c_port", "2026-03-10")] }), [APRIL]);

    expect(closure?.groups[0]).toMatchObject({ verdict: "will_leave", retainedUntil: null });
  });

  it("un bon remis non soldé retient la facture, et porte son écart", () => {
    const unsettled = row("c_port", null, { settlement: "unsettled", receivedOn: "2026-03-15" });

    const [closure] = closureBoard(facts({ orders: [unsettled] }), [APRIL]);

    expect(closure?.groups[0]).toMatchObject({
      verdict: "retained",
      orderBlockers: ["order_unsettled"],
    });
    expect(closure?.groups[0]?.orders[0]?.gaps).toEqual(["unsettled"]);
  });

  it("une clôture passée retenue dont des bons attendent : « retenue », son refus et sa date limite", () => {
    const waiting = row("c_port", "2026-03-10");

    const [march] = closureBoard(
      facts({
        orders: [waiting],
        outcomes: [blocked(APRIL)],
        progress: { floorDay: "2026-02-01", lastRunClosure: APRIL },
        now: new Date(APRIL.getTime() + 86_400_000),
      }),
      [APRIL],
    );

    expect(march?.passed).toBe(true);
    expect(march?.groups).toEqual([
      expect.objectContaining({
        verdict: "retained",
        retainedMessage: "1 bon(s) ne sont pas pointés : ORD-1.",
        retainedUntil: invoicingMomentOf(MAY),
      }),
    ]);
    expect(march?.groups[0]?.orders.map((o) => o.order.orderId)).toEqual([waiting.order.orderId]);
  });

  it("retenue, ses bons facturés depuis : « reprise le » jour de la facture qui les a pris", () => {
    const later: ClosureOutcome = {
      ...blocked(MAY),
      outcome: "issued",
      message: null,
      recordedAt: invoicingMomentOf(MAY),
    };

    const [april] = closureBoard(
      facts({
        outcomes: [blocked(APRIL), later],
        progress: { floorDay: "2026-02-01", lastRunClosure: MAY },
        now: new Date(MAY.getTime() + 86_400_000),
      }),
      [APRIL],
    );

    expect(april?.groups).toEqual([
      expect.objectContaining({ verdict: "resumed", resumedOn: "2026-04-30", orders: [] }),
    ]);
  });

  it("dit les arrêts ouverts comme un écart du bon", () => {
    const stopped = row("c_port", "2026-03-10");

    const [closure] = closureBoard(
      facts({ orders: [stopped], openStops: new Set([stopped.order.orderId]) }),
      [APRIL],
    );

    expect(closure?.groups[0]?.orders[0]?.gaps).toEqual(["open_stop"]);
  });

  it("une clôture sans bon n’a aucune facture", () => {
    expect(closureBoard(facts(), [MARCH])[0]?.groups).toEqual([]);
  });
});
