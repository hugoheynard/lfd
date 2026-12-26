import { closureViewOf } from "../../../application/queries/closure-board.view.js";
import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import {
  defaultModes,
  paris,
} from "../../../../domain/services/__tests__/billing-mode-fixtures.js";
import { InvoicingCalendar } from "../../../../domain/services/invoicing-calendar.js";
import { invoicingMomentOf } from "../../../../domain/services/invoicing-closures.js";
import type { SeparateOrder } from "../../../../domain/services/separate-invoices.js";
import type { ClosureOrder, ClosureOutcome } from "../../ports/closure-board.reader.js";
import { closureBoard, type BoardFacts, type ClosureContext } from "../closure-board.js";

/** La vue par clôture et les commandes à part. Les jours ne se comparent qu'entre eux. */
const APRIL = paris("2026-04-01");
const MAY = paris("2026-05-01");
const PLACED = new Date("2026-03-02T08:00:00.000Z");
const APART: SeparateOrder = { orderId: "o2", orderNumber: "ORD-2" };

function row(orderId: string, separateOrder?: SeparateOrder): ClosureOrder {
  return {
    settledOn: "2026-03-10",
    ...(separateOrder === undefined ? {} : { separateOrder }),
    order: {
      orderId,
      orderNumber: `ORD-${orderId.slice(1)}`,
      companyId: "c_port",
      placedAt: PLACED,
      receivedOn: "2026-03-10",
      billedCompanyId: null,
      frozen: frozenOrder(orderId, PLACED),
      deliveryNoteNumbers: [],
      budgetCommitment: null,
      ...(separateOrder === undefined ? {} : { separateOrderId: separateOrder.orderId }),
      notPointed: false,
      adjustmentPendingSince: null,
    },
  };
}

function outcome(
  closesAt: Date,
  result: ClosureOutcome["outcome"],
  separateOrder?: SeparateOrder,
): ClosureOutcome {
  return {
    closesAt,
    payerId: "c_port",
    payerName: "Boulangerie du Port",
    mandateId: null,
    budgetCommitment: null,
    ...(separateOrder === undefined ? {} : { separateOrder }),
    outcome: result,
    message: result === "blocked" ? "Un refus." : null,
    recordedAt: invoicingMomentOf(closesAt),
  };
}

function context(onQuote: boolean): ClosureContext {
  return {
    legalEntityId: "le_1",
    follows: [],
    mandates: [],
    collectionForms: new Map(),
    collectionMeansOf: () => "sepa_debit",
    commitmentRequirements: new Map(
      onQuote
        ? [
            [
              "c_port",
              {
                commitmentRequired: true,
                serviceCodeRequired: false,
                timing: "on_period_quote" as const,
              },
            ],
          ]
        : [],
    ),
    names: new Map(),
  };
}

function facts(overrides: Partial<BoardFacts>, onQuote = false): BoardFacts {
  return {
    calendar: InvoicingCalendar.of(defaultModes(), []),
    orders: [],
    follows: [],
    progress: { floorDay: "2026-02-01", lastRunClosure: null },
    outcomes: [],
    unpointed: new Set(),
    pendingProposals: new Map(),
    openStops: new Set(),
    contextAt: () => context(onQuote),
    payerBlockers: () => [],
    now: new Date(MAY.getTime() + 86_400_000),
    ...overrides,
  };
}

const groupsAt = (given: BoardFacts, closesAt: Date) =>
  closureBoard(given, [closesAt])[0]?.groups ?? [];

describe("closureBoard — les commandes à part", () => {
  it("une ligne par facture : la commande à part est nommée, l'habituelle ne l'est pas", () => {
    const board = closureBoard(facts({ orders: [row("o1"), row("o2", APART), row("o3")] }), [
      APRIL,
    ]);

    const views = board.flatMap((closure) => closureViewOf(closure).groups);
    expect(views.map((view) => [view.separateOrder, view.orderCount])).toEqual([
      [undefined, 2],
      [APART, 1],
    ]);
  });

  it("un payeur sur devis de période n'a qu'un groupe, rangé en devis", () => {
    const groups = groupsAt(facts({ orders: [row("o1"), row("o2", APART)] }, true), APRIL);

    expect(groups.map((group) => [group.orders.length, group.periodQuote])).toEqual([[2, true]]);
  });

  it("retenue à part : ses bons attendent toujours sous sa clé", () => {
    const given = facts({
      orders: [row("o1"), row("o2", APART)],
      outcomes: [outcome(APRIL, "blocked", APART)],
      progress: { floorDay: "2026-02-01", lastRunClosure: APRIL },
    });

    expect(groupsAt(given, APRIL)).toEqual([
      expect.objectContaining({ verdict: "retained", separateOrder: APART }),
    ]);
  });

  /** Régression : le refus d'une marque retirée se lisait « reprise » par la facture d'un autre bon. */
  it("marque retirée ou commande annulée : le refus ne se montre plus, ni « repris »", () => {
    const progress = { floorDay: "2026-02-01", lastRunClosure: MAY };
    const outcomes = [outcome(APRIL, "blocked", APART), outcome(MAY, "issued")];

    expect(groupsAt(facts({ progress, outcomes, orders: [row("o2")] }), APRIL)).toEqual([]);
    expect(groupsAt(facts({ progress, outcomes }), APRIL)).toEqual([]);
  });

  it("reprise le jour de la facture qui la porte à part, et de celle-là seulement", () => {
    const given = facts({
      progress: { floorDay: "2026-02-01", lastRunClosure: MAY },
      outcomes: [
        outcome(APRIL, "blocked", APART),
        outcome(APRIL, "blocked"),
        outcome(MAY, "issued", APART),
      ],
    });

    expect(
      groupsAt(given, APRIL).map((group) => [group.separateOrder, group.verdict, group.resumedOn]),
    ).toEqual([
      [APART, "resumed", "2026-04-30"],
      [undefined, "resumed", null],
    ]);
  });
});
