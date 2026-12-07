import type { BoardClosure } from "../../../adjustments/domain/services/closure-board.js";
import type { BoardGroup } from "../../../adjustments/domain/services/closure-board-group.js";
import { paris } from "../../../domain/services/__tests__/billing-mode-fixtures.js";
import { invoicingMomentOf } from "../../../domain/services/invoicing-closures.js";
import { upcomingInvoicesOf } from "../closure-upcoming-invoices.js";

/** Les clôtures ne se comparent qu'entre elles, jamais à l'horloge. */
const APRIL = paris("2026-04-01");

function group(overrides: Partial<BoardGroup>): BoardGroup {
  return {
    payerId: "c_port",
    payerName: "Boulangerie du Port",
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

function board(groups: readonly BoardGroup[]): BoardClosure {
  return { closesAt: APRIL, issuesAt: invoicingMomentOf(APRIL), passed: false, modes: [], groups };
}

describe("upcomingInvoicesOf — combien de factures partiront", () => {
  it("compte celles qui partiront et celles qu'un manque retient, ni devis ni groupe repris", () => {
    expect(
      upcomingInvoicesOf(
        board([
          group({}),
          group({ mandateReference: "RUM-2" }),
          group({ verdict: "retained" }),
          group({ periodQuote: true }),
          group({ verdict: "resumed" }),
        ]),
      ),
    ).toEqual({ toIssue: 2, retained: 1 });
  });

  it("ne compte rien sans clôture au tableau", () => {
    expect(upcomingInvoicesOf(undefined)).toEqual({ toIssue: 0, retained: 0 });
  });
});
