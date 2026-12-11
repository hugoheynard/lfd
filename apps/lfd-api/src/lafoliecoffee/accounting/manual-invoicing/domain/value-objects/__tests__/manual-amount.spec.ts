import { InvalidManualAmountError } from "../../errors/manual-invoice-errors.js";
import { ManualAmount } from "../manual-amount.js";

describe("ManualAmount — une remise saisie, en pourcentage ou en montant", () => {
  it("garde un pourcentage en points de base et un montant entier", () => {
    expect(ManualAmount.percent(500).value).toEqual({ kind: "percent", basisPoints: 500 });
    expect(ManualAmount.amount(120).value).toEqual({ kind: "amount", value: 120 });
  });

  it.each([0, -1, 1.5, Number.NaN])("refuse %p en pourcentage comme en montant", (value) => {
    expect(() => ManualAmount.percent(value)).toThrow(InvalidManualAmountError);
    expect(() => ManualAmount.amount(value)).toThrow(InvalidManualAmountError);
  });

  it("nomme un pourcentage à la française", () => {
    expect(ManualAmount.percentLabel(500)).toBe("5 %");
    expect(ManualAmount.percentLabel(1250)).toBe("12,5 %");
  });
});
