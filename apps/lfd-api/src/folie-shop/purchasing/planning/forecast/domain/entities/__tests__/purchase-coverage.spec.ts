import { InvalidCoverageError } from "../../errors/forecast-errors.js";
import { PurchaseCoverage } from "../purchase-coverage.js";

describe("La couverture voulue", () => {
  it("se change, se retire, et revient quand on la repose", () => {
    const coverage = PurchaseCoverage.set("c-1", 8);
    expect([coverage.change(8), coverage.change(10)]).toEqual([false, true]);
    expect([coverage.withdraw(new Date(0)), coverage.withdraw(new Date(1))]).toEqual([true, false]);
    expect(coverage.change(10)).toBe(true);
    expect(coverage.toPersistence()).toEqual({ categoryId: "c-1", weeks: 10, withdrawnAt: null });
  });

  it.each([0, 53, 1.5, Number.NaN])("refuse %s semaines", (weeks) => {
    expect(() => PurchaseCoverage.set("c-1", weeks)).toThrow(InvalidCoverageError);
  });
});
