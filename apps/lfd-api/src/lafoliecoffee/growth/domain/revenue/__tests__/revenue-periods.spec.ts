import { daysOf, revenuePeriodsOf } from "../revenue-periods.js";

// Des dates comparées entre elles, jamais à l'horloge : elles sont le sujet.
describe("revenuePeriodsOf", () => {
  it("compare le mois en cours aux mêmes jours du mois d'avant", () => {
    expect(revenuePeriodsOf("2026-12-11", "month")).toEqual({
      current: { from: "2026-12-01", to: "2026-12-11" },
      previous: { from: "2026-11-01", to: "2026-11-11" },
    });
  });

  it("s'arrête au dernier jour d'un mois d'avant plus court", () => {
    expect(revenuePeriodsOf("2026-12-31", "month").previous).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(revenuePeriodsOf("2027-03-30", "month").previous.to).toBe("2027-02-28");
  });

  it("passe l'année", () => {
    expect(revenuePeriodsOf("2027-01-05", "month").previous).toEqual({
      from: "2026-12-01",
      to: "2026-12-05",
    });
  });

  it("lit un mois passé entier, comparé au mois d'avant entier", () => {
    expect(revenuePeriodsOf("2026-12-11", "month", "2026-11")).toEqual({
      current: { from: "2026-11-01", to: "2026-11-30" },
      previous: { from: "2026-10-01", to: "2026-10-31" },
    });
    expect(revenuePeriodsOf("2027-03-30", "month", "2027-01")).toEqual({
      current: { from: "2027-01-01", to: "2027-01-31" },
      previous: { from: "2026-12-01", to: "2026-12-31" },
    });
    expect(revenuePeriodsOf("2027-03-30", "month", "2026-12").current.to).toBe("2026-12-31");
  });

  it("lit le mois en cours, ou un mois à venir, comme le mois en cours", () => {
    const running = revenuePeriodsOf("2026-12-11", "month");
    expect(revenuePeriodsOf("2026-12-11", "month", "2026-12")).toEqual(running);
    expect(revenuePeriodsOf("2026-12-11", "month", "2027-02")).toEqual(running);
  });

  it.each(["30", "90", "365"] as const)("compare %s jours aux précédents, sans trou", (period) => {
    const { current, previous } = revenuePeriodsOf("2026-12-11", period);
    expect(daysOf(current)).toHaveLength(Number(period));
    expect(daysOf(previous)).toHaveLength(Number(period));
    expect(daysOf({ from: previous.from, to: current.to })).toHaveLength(2 * Number(period));
  });
});
