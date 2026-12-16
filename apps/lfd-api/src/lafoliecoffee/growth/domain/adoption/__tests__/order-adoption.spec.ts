import { orderAdoptionOf } from "../order-adoption.js";

const PERIODS = {
  current: { from: "2026-12-01", to: "2026-12-11" },
  previous: { from: "2026-11-01", to: "2026-11-11" },
};
const NONE = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };

describe("orderAdoptionOf", () => {
  it("rend les trois horizons à zéro sans aucune commande", () => {
    expect(orderAdoptionOf("month", PERIODS, []).byHorizon).toEqual([
      { key: "in_advance", current: NONE, previous: NONE },
      { key: "same_day", current: NONE, previous: NONE },
      { key: "immediate_pickup", current: NONE, previous: NONE },
    ]);
  });

  it("range chaque case dans son horizon et sa période", () => {
    const now = { orders: 10, teamOrders: 4, clientOrders: 5, automaticOrders: 1 };
    const before = { orders: 8, teamOrders: 6, clientOrders: 2, automaticOrders: 0 };
    const immediate = { orders: 3, teamOrders: 3, clientOrders: 0, automaticOrders: 0 };
    const view = orderAdoptionOf("month", PERIODS, [
      { period: "current", horizon: "immediate_pickup", ...immediate },
      { period: "previous", horizon: "in_advance", ...before },
      { period: "current", horizon: "in_advance", ...now },
    ]);
    expect(view).toEqual({
      period: "month",
      ...PERIODS,
      byHorizon: [
        { key: "in_advance", current: now, previous: before },
        { key: "same_day", current: NONE, previous: NONE },
        { key: "immediate_pickup", current: immediate, previous: NONE },
      ],
    });
  });
});
