import { EventPeriodReversedError } from "../../errors/event-errors.js";
import { day, period } from "../../entities/__tests__/event-fixtures.js";

describe("EventPeriod", () => {
  it("retient ses deux bornes, et rien au-delà", () => {
    const three = period("2026-12-30", "2027-01-01");
    expect(
      ["2026-12-29", "2026-12-30", "2027-01-01", "2027-01-02"].map((d) => three.includes(day(d))),
    ).toEqual([false, true, true, false]);
  });

  it("refuse une fin avant le début ; un seul jour est une période", () => {
    expect(() => period("2026-12-05", "2026-12-04")).toThrow(EventPeriodReversedError);
    expect(period("2026-12-05").isSingleDay).toBe(true);
  });

  it("se déplace en gardant sa durée, par-dessus un changement d'heure", () => {
    const moved = period("2027-03-26", "2027-03-29").startingOn(day("2027-03-27"));
    expect(moved.end.value).toBe("2027-03-30");
    expect(moved.hasSameLengthAs(period("2026-12-01", "2026-12-04"))).toBe(true);
  });
});
