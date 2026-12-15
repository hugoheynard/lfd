import {
  FutureValuationPeriodError,
  InvalidValuationDayError,
  InvalidValuationMonthError,
  ReversedValuationPeriodError,
  UnfinishedValuationDayError,
  UnfinishedValuationMonthError,
} from "../valuation-errors.js";
import { endOfPastDay, ValuationPeriod } from "../valuation-period.js";

/** Les dates ne sont comparées qu'entre elles : `today` est une donnée du test. */
const TODAY = "2000-04-10";
const HOUR_MS = 3_600_000;

describe("ValuationPeriod — des jours de Paris", () => {
  it("va du premier minuit au minuit qui suit le dernier jour", () => {
    const period = ValuationPeriod.of({ from: "2000-01-05", to: "2000-01-06" }, TODAY);
    expect(period.start.toISOString()).toBe("2000-01-04T23:00:00.000Z");
    expect(period.end.toISOString()).toBe("2000-01-06T23:00:00.000Z");
  });

  it("compte 23 heures le jour du passage à l'heure d'été", () => {
    const { start, end } = ValuationPeriod.of({ from: "2000-03-26", to: "2000-03-26" }, TODAY);
    expect((end.getTime() - start.getTime()) / HOUR_MS).toBe(23);
  });

  it("prend aujourd'hui, refuse demain", () => {
    expect(ValuationPeriod.of({ from: TODAY, to: TODAY }, TODAY).to).toBe(TODAY);
    expect(() => ValuationPeriod.of({ from: TODAY, to: "2000-04-11" }, TODAY)).toThrow(
      FutureValuationPeriodError,
    );
  });

  it("refuse une période à l'envers et un jour qui n'existe pas", () => {
    expect(() => ValuationPeriod.of({ from: "2000-01-02", to: "2000-01-01" }, TODAY)).toThrow(
      ReversedValuationPeriodError,
    );
    for (const from of ["2000-02-30", "2000-1-1", "hier", ""]) {
      expect(() => ValuationPeriod.of({ from, to: TODAY }, TODAY)).toThrow(
        InvalidValuationDayError,
      );
    }
  });
});

describe("ValuationPeriod.ofMonth", () => {
  it.each([
    ["2000-02", "2000-02-01", "2000-02-29"],
    ["1999-12", "1999-12-01", "1999-12-31"],
    ["2000-03", "2000-03-01", "2000-03-31"],
  ])("%s : du premier au dernier jour", (month, from, to) => {
    expect(ValuationPeriod.ofMonth(month, TODAY)).toMatchObject({ from, to });
  });

  it("refuse le mois en cours, et l'accepte dès le premier du suivant", () => {
    expect(() => ValuationPeriod.ofMonth("2000-04", TODAY)).toThrow(UnfinishedValuationMonthError);
    expect(() => ValuationPeriod.ofMonth("2000-04", "2000-04-30")).toThrow(
      UnfinishedValuationMonthError,
    );
    expect(ValuationPeriod.ofMonth("2000-04", "2000-05-01").to).toBe("2000-04-30");
  });

  it.each(["2000-13", "2000-00", "2000", "avril"])("refuse « %s »", (month) => {
    expect(() => ValuationPeriod.ofMonth(month, TODAY)).toThrow(InvalidValuationMonthError);
  });
});

describe("endOfPastDay", () => {
  it("rend le minuit de Paris qui clôt un jour passé", () => {
    expect(endOfPastDay("2000-04-09", TODAY).toISOString()).toBe("2000-04-09T22:00:00.000Z");
  });

  it("refuse aujourd'hui, dont la valeur bouge encore", () => {
    expect(() => endOfPastDay(TODAY, TODAY)).toThrow(UnfinishedValuationDayError);
  });
});
