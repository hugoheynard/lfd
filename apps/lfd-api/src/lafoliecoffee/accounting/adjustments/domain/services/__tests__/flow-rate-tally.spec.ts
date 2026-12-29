import { FlowRateCountsInconsistentError } from "../../errors/flow-rate-errors.js";
import {
  byFulfillmentOf,
  bySettlementOf,
  sumOf,
  tallyOf,
  type FlowCell,
} from "../flow-rate-tally.js";

describe("tallyOf", () => {
  it("🔴 le cas du plan : 4 servies, 1 rattrapée, 2 en souffrance → 1 passée, 25 %", () => {
    expect(tallyOf({ served: 4, adjusted: 1, suffering: 2 })).toEqual({
      served: 4,
      adjusted: 1,
      suffering: 2,
      passed: 1,
      rate: 25,
    });
  });

  it("arrondit à l'unité", () => {
    expect(tallyOf({ served: 3, adjusted: 1, suffering: 0 }).rate).toBe(67);
    expect(tallyOf({ served: 3, adjusted: 2, suffering: 0 }).rate).toBe(33);
    expect(tallyOf({ served: 8, adjusted: 1, suffering: 0 }).rate).toBe(88); // 87,5
  });

  it("🔴 sans commande servie, pas de taux — jamais 100 %", () => {
    expect(tallyOf({ served: 0, adjusted: 0, suffering: 0 })).toEqual({
      served: 0,
      adjusted: 0,
      suffering: 0,
      passed: 0,
      rate: null,
    });
  });

  it("tout passé par le flux : 100 %", () => {
    expect(tallyOf({ served: 5, adjusted: 0, suffering: 0 }).rate).toBe(100);
  });

  it("refuse des comptes qui se contredisent, plutôt qu'un taux faux", () => {
    expect(() => tallyOf({ served: 2, adjusted: 2, suffering: 1 })).toThrow(
      FlowRateCountsInconsistentError,
    );
    expect(() => tallyOf({ served: 2, adjusted: -1, suffering: 0 })).toThrow(
      FlowRateCountsInconsistentError,
    );
  });
});

const CELLS: readonly FlowCell[] = [
  { fulfillment: "pickup", settlement: "account", served: 3, adjusted: 1, suffering: 0 },
  { fulfillment: "delivery", settlement: "account", served: 4, adjusted: 1, suffering: 1 },
  { fulfillment: "pickup", settlement: "shop_till", served: 1, adjusted: 0, suffering: 1 },
];

describe("sumOf", () => {
  it("additionne chaque compte", () => {
    expect(sumOf(CELLS)).toEqual({ served: 8, adjusted: 2, suffering: 2 });
    expect(sumOf([])).toEqual({ served: 0, adjusted: 0, suffering: 0 });
  });
});

describe("byFulfillmentOf / bySettlementOf", () => {
  it("rend chaque mode, dans l'ordre du contrat, sommé sur l'autre axe", () => {
    expect(byFulfillmentOf(CELLS)).toEqual([
      {
        fulfillment: "pickup",
        tally: { served: 4, adjusted: 1, suffering: 1, passed: 2, rate: 50 },
      },
      {
        fulfillment: "delivery",
        tally: { served: 4, adjusted: 1, suffering: 1, passed: 2, rate: 50 },
      },
    ]);
  });

  it("garde un règlement sans commande, à zéro et sans taux", () => {
    expect(bySettlementOf(CELLS)).toEqual([
      {
        settlement: "account",
        tally: { served: 7, adjusted: 2, suffering: 1, passed: 4, rate: 57 },
      },
      {
        settlement: "card",
        tally: { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null },
      },
      {
        settlement: "shop_till",
        tally: { served: 1, adjusted: 0, suffering: 1, passed: 0, rate: 0 },
      },
      {
        settlement: "third_party_app",
        tally: { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null },
      },
      {
        settlement: "billed_outside",
        tally: { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null },
      },
    ]);
  });
});
