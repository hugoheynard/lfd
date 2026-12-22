import { InvalidRetailSaleAmountsError } from "../../errors/retail-sale-errors.js";
import { RetailSaleAmounts } from "../retail-sale-amounts.js";

const BREAD = { rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 };
const JUICE = { rate: 20, htCents: 500, vatCents: 100, ttcCents: 600 };

describe("RetailSaleAmounts", () => {
  it("range les taux du plus bas au plus haut, tait un taux vide, et additionne", () => {
    const amounts = RetailSaleAmounts.of([
      JUICE,
      { rate: 10, htCents: 0, vatCents: 0, ttcCents: 0 },
      BREAD,
    ]);
    expect(amounts.rates).toEqual([BREAD, JUICE]);
    expect([amounts.htCents, amounts.vatCents, amounts.ttcCents]).toEqual([2_490, 210, 2_700]);
    expect(amounts.vatOf(5.5)).toBe(110);
    expect(amounts.vatOf(10)).toBe(0);
  });

  it("somme les bons remis taux par taux", () => {
    expect(RetailSaleAmounts.sumOf([[BREAD], [BREAD, JUICE]]).rates).toEqual([
      { rate: 5.5, htCents: 3_980, vatCents: 220, ttcCents: 4_200 },
      JUICE,
    ]);
  });

  it.each([
    ["ne s'additionne pas", [{ ...BREAD, ttcCents: 2_101 }]],
    ["est négatif", [{ rate: 5.5, htCents: -10, vatCents: 10, ttcCents: 0 }]],
    ["n'est pas entier", [{ rate: 5.5, htCents: 1.5, vatCents: 0.5, ttcCents: 2 }]],
    ["porte un taux négatif", [{ ...BREAD, rate: -1 }]],
    ["porte deux fois le même taux", [BREAD, BREAD]],
  ])("refuse un détail qui %s", (_case, rates) => {
    expect(() => RetailSaleAmounts.of(rates)).toThrow(InvalidRetailSaleAmountsError);
  });

  it("rend chaque taux à l'identique au solde, au prorata sinon, et rien au-delà", () => {
    const amounts = RetailSaleAmounts.of([BREAD, JUICE]);
    expect(amounts.shareOf(2_700)?.rates).toEqual([BREAD, JUICE]);
    const part = amounts.shareOf(270);
    expect(part?.rates.map((one) => one.ttcCents)).toEqual([210, 60]);
    expect(amounts.minus(part === null ? [] : [part]).ttcCents).toBe(2_430);
    expect(amounts.shareOf(2_701)).toBeNull();
  });
});
