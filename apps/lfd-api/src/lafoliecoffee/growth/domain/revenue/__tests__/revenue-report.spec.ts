import { revenueReportOf, type RevenueTally } from "../revenue-report.js";

const PERIODS = {
  current: { from: "2026-12-01", to: "2026-12-03" },
  previous: { from: "2026-11-01", to: "2026-11-03" },
};

function tally(over: Partial<RevenueTally>): RevenueTally {
  return {
    day: "2026-12-01",
    clientele: "pro",
    fulfillment: "pickup",
    orders: 1,
    revenueHtCents: 1_000,
    revenueTtcCents: 1_055,
    goodsHtCents: 900,
    ...over,
  };
}

const report = (tallies: readonly RevenueTally[]) =>
  revenueReportOf("month", PERIODS, tallies, [], [], []);

describe("revenueReportOf", () => {
  it("sépare les deux périodes et ignore les jours entre elles", () => {
    const view = report([
      tally({}),
      tally({ day: "2026-11-02", revenueHtCents: 400 }),
      tally({ day: "2026-11-20", revenueHtCents: 9_999 }),
    ]);
    expect(view.current.revenueHtCents).toBe(1_000);
    expect(view.previous.revenueHtCents).toBe(400);
  });

  it("remplit à zéro les jours sans vente, et y garde le cumul", () => {
    expect(report([tally({ day: "2026-12-02" })]).current.days).toEqual([
      { day: "2026-12-01", revenueHtCents: 0, cumulativeHtCents: 0 },
      { day: "2026-12-02", revenueHtCents: 1_000, cumulativeHtCents: 1_000 },
      { day: "2026-12-03", revenueHtCents: 0, cumulativeHtCents: 1_000 },
    ]);
  });

  it("rend un total égal à la somme des parts, des deux ventilations", () => {
    const view = report([
      tally({}),
      tally({ clientele: "public", fulfillment: "delivery", revenueHtCents: 333 }),
      tally({ clientele: "unknown", revenueHtCents: 7 }),
    ]);
    const total = (shares: readonly { revenueHtCents: number }[]) =>
      shares.reduce((sum, share) => sum + share.revenueHtCents, 0);
    expect(total(view.byClientele)).toBe(view.current.revenueHtCents);
    expect(total(view.byFulfillment)).toBe(view.current.revenueHtCents);
  });

  it("calcule le panier moyen sur les marchandises, et n'en invente pas sans commande", () => {
    const view = report([tally({ orders: 2, goodsHtCents: 901 })]);
    expect(view.current.averageBasketHtCents).toBe(451);
    expect(view.previous.averageBasketHtCents).toBeNull();
  });

  it("rend des zéros pour une période sans livraison, jamais un trou", () => {
    const totals = {
      orders: 3,
      revenueHtCents: 9_000,
      feesHtCents: 500,
      offeredOrders: 1,
      offeredClients: 1,
      offeredCompanies: 1,
      waivedHtCents: 250,
      waivedByThresholdHtCents: 250,
      waivedByPromotionHtCents: 0,
    };
    const { deliveryFees } = revenueReportOf(
      "month",
      PERIODS,
      [],
      [{ period: "current", ...totals }],
      [],
      [],
    );
    expect(deliveryFees.current).toEqual(totals);
    expect(deliveryFees.previous).toMatchObject({ orders: 0, waivedHtCents: 0 });
  });

  it("rend la part par activité telle que le domaine l'a repliée", () => {
    const byActivity = [
      {
        key: "other",
        label: "Autre activité",
        orders: 1,
        revenueHtCents: 10,
        previousRevenueHtCents: 0,
      },
      {
        key: "unknown",
        label: "Activité non renseignée",
        orders: 1,
        revenueHtCents: 5,
        previousRevenueHtCents: 7,
      },
    ];
    const view = revenueReportOf("month", PERIODS, [], [], [], byActivity);
    expect(view.byActivity).toBe(byActivity);
    expect(view.activityRevenueHtCents).toBe(15);
  });

  it("ne montre la clientèle inconnue que si elle a vendu", () => {
    expect(report([tally({})]).byClientele.map((share) => share.key)).toEqual(["pro", "public"]);
    const before = report([tally({ day: "2026-11-01", clientele: "unknown" })]);
    expect(before.byClientele.map((share) => share.key)).toContain("unknown");
  });
});
