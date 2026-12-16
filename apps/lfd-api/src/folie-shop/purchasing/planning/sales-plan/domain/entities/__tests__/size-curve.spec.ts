import { InvalidSizeCurveError } from "../../errors/sales-plan-errors.js";
import { SizeCurve } from "../size-curve.js";

const weight = (sizeCode: string, part: number) => ({ sizeCode, weight: part });

describe("La courbe de tailles d'une catégorie", () => {
  it("se change, sans égard à l'ordre des tailles", () => {
    const curve = SizeCurve.set("c-1", [weight(" S ", 1), weight("M", 2)]);
    expect(curve.change([weight("M", 2), weight("S", 1)])).toBe(false);
    expect(curve.change([weight("M", 2), weight("S", 2)])).toBe(true);
    expect(curve.change([weight("M", 2)])).toBe(true);
  });

  it("retirée, la même courbe la remet en vigueur", () => {
    const curve = SizeCurve.set("c-1", [weight("S", 1)]);
    expect([curve.withdraw(new Date(0)), curve.withdraw(new Date(1))]).toEqual([true, false]);
    expect(curve.change([weight("S", 1)])).toBe(true);
    expect(curve.toPersistence().withdrawnAt).toBeNull();
  });

  it.each([
    [[]],
    [[weight("S", 0)]],
    [[weight("S", 1.5)]],
    [[weight("S", 10_001)]],
    [[weight(" ", 1)]],
    [[weight("S", 1), weight("S ", 2)]],
  ])("refuse %j", (weights) => {
    expect(() => SizeCurve.set("c-1", weights)).toThrow(InvalidSizeCurveError);
  });
});
