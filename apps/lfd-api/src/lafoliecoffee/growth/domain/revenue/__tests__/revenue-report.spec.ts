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

const report = (tallies: readonly RevenueTally[]) => revenueReportOf("month", PERIODS, tallies, []);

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

  it("remplit à zéro les jours sans vente", () => {
    expect(report([tally({ day: "2026-12-02" })]).current.days).toEqual([
      { day: "2026-12-01", revenueHtCents: 0 },
      { day: "2026-12-02", revenueHtCents: 1_000 },
      { day: "2026-12-03", revenueHtCents: 0 },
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

  it("ne montre la clientèle inconnue que si elle a vendu", () => {
    expect(report([tally({})]).byClientele.map((share) => share.key)).toEqual(["pro", "public"]);
    const before = report([tally({ day: "2026-11-01", clientele: "unknown" })]);
    expect(before.byClientele.map((share) => share.key)).toContain("unknown");
  });
});
