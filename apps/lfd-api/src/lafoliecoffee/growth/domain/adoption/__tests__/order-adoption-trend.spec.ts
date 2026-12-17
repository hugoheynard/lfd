import { orderAdoptionTrendOf } from "../order-adoption-trend.js";

const NONE = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };
const WEEKS = [
  { from: "2026-11-30", to: "2026-12-06" },
  { from: "2026-12-07", to: "2026-12-13" },
];

describe("orderAdoptionTrendOf", () => {
  it("somme les jours de chaque barre, bornes comprises, sans mélanger les horizons", () => {
    const one = { orders: 2, teamOrders: 1, clientOrders: 1, automaticOrders: 0 };
    const view = orderAdoptionTrendOf(
      "week",
      WEEKS,
      [
        { day: "2026-11-30", horizon: "in_advance", ...one },
        { day: "2026-12-06", horizon: "in_advance", ...one },
        { day: "2026-12-06", horizon: "same_day", ...one },
        { day: "2026-12-06", horizon: "immediate_pickup", ...one, teamOrders: 2, clientOrders: 0 },
      ],
      [],
    );

    expect(view.points).toEqual([
      {
        ...WEEKS[0],
        inAdvance: { orders: 4, teamOrders: 2, clientOrders: 2, automaticOrders: 0 },
        immediatePickup: { orders: 2, teamOrders: 2, clientOrders: 0, automaticOrders: 0 },
      },
      { ...WEEKS[1], inAdvance: NONE, immediatePickup: NONE },
    ]);
  });

  it("range chaque compte dans son horizon, et tait le jour même", () => {
    const account = {
      clientKey: "company:c1",
      companyId: "c1",
      name: "Le Piaf",
      orders: 3,
      teamOrders: 2,
    };
    const { accounts } = orderAdoptionTrendOf(
      "day",
      [],
      [],
      [
        { horizon: "in_advance", ...account },
        { horizon: "same_day", ...account },
      ],
    );

    expect(accounts).toEqual({ inAdvance: [account], immediatePickup: [] });
  });
});
