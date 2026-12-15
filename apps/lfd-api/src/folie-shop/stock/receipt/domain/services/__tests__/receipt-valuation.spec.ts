import type { ApproachCost } from "../../../../channels/purchasing/index.js";
import { goodsInMillicents, valueReceipt, type PricedPieces } from "../receipt-valuation.js";

const EURO_RATE = 1_000_000n;
const euros = (pieces: number, unitPriceMinor: number): PricedPieces => ({
  pieces,
  unitPriceMinor,
  currencyExponent: 2,
  perEuroMicros: EURO_RATE,
});
const sum = (values: readonly bigint[]) => values.reduce((acc, value) => acc + value, 0n);
const landedOf = (lines: readonly PricedPieces[], costs: readonly ApproachCost[]) =>
  valueReceipt(lines, costs).lines.map((line) => line.landedMillicents);

describe("la conversion d'une ligne en euros", () => {
  it("convertit la ligne entière, arrondie une seule fois", () => {
    // 1 000 pièces à 4,50 $, un euro = 1,0832 $ : 4 500 ÷ 1,0832 = 4 154,35745937… €
    const line = { ...euros(1000, 450), perEuroMicros: 1_083_200n };
    expect(goodsInMillicents(line)).toBe(415_435_746n);
  });

  /** La conversion par pièce donnerait 415 436 × 1 000 = 415 436 000. */
  it("n'est pas la conversion d'une pièce multipliée", () => {
    const rate = { perEuroMicros: 1_083_200n };
    const one = goodsInMillicents({ ...euros(1, 450), ...rate });
    expect(one).toBe(415_436n);
    expect(goodsInMillicents({ ...euros(1000, 450), ...rate })).not.toBe(one * 1000n);
  });

  it("lit l'unité mineure dans l'exposant de la devise", () => {
    // 10 pièces à 1 200 yens, un euro = 163,52 yens : 73,3855185909… €
    const yen = { pieces: 10, unitPriceMinor: 1200, currencyExponent: 0 };
    expect(goodsInMillicents({ ...yen, perEuroMicros: 163_520_000n })).toBe(7_338_552n);
    // 10 pièces à 12,345 dinars, un euro = 3,3 dinars : 37,4090909… €
    const dinar = { pieces: 10, unitPriceMinor: 12_345, currencyExponent: 3 };
    expect(goodsInMillicents({ ...dinar, perEuroMicros: 3_300_000n })).toBe(3_740_909n);
  });

  it("en euros, ne change rien ; la moitié exacte monte", () => {
    expect(goodsInMillicents(euros(3, 1234))).toBe(3_702_000n);
    // 0,01 ÷ 2 000 = 0,000005 € : une demie de millicentime.
    expect(goodsInMillicents({ ...euros(1, 1), perEuroMicros: 2_000_000_000n })).toBe(1n);
    expect(goodsInMillicents({ ...euros(1, 1), perEuroMicros: 2_000_000_001n })).toBe(0n);
  });
});

describe("la répartition des frais d'approche", () => {
  const lines = [euros(10, 1000), euros(20, 1000), euros(30, 100)];

  it("à la valeur, ou aux pièces", () => {
    // Valeurs 100, 200 et 30 € ; 33 € de frais se partagent 10, 20 et 3 €.
    expect(landedOf(lines, [{ amountCents: 3300, allocation: "value" }])).toEqual([
      1_000_000n,
      2_000_000n,
      300_000n,
    ]);
    expect(landedOf(lines, [{ amountCents: 6000, allocation: "pieces" }])).toEqual([
      1_000_000n,
      2_000_000n,
      3_000_000n,
    ]);
  });

  it("chaque frais suit sa clé, et leur somme redonne les frais au millicentime", () => {
    const costs: readonly ApproachCost[] = [
      { amountCents: 125_001, allocation: "value" },
      { amountCents: 48_217, allocation: "value" },
      { amountCents: 7, allocation: "pieces" },
      { amountCents: 1, allocation: "pieces" },
    ];
    const odd = [
      { ...euros(7, 333), perEuroMicros: 1_083_200n },
      { ...euros(13, 777), perEuroMicros: 7_812_345n },
      euros(1, 1),
      { pieces: 17, unitPriceMinor: 1999, currencyExponent: 0, perEuroMicros: 163_520_001n },
    ];
    const valued = valueReceipt(odd, costs);
    expect(sum(valued.lines.map((line) => line.landedMillicents))).toBe(
      (125_001n + 48_217n + 8n) * 1000n,
    );
    expect(valued.unallocatedMillicents).toBe(0n);
  });

  it("à la valeur, se lit sur les valeurs converties, pas sur les prix en devise", () => {
    // 100 € d'un côté, 100 yens de l'autre : les frais vont presque tous à l'euro.
    const yen = {
      pieces: 1,
      unitPriceMinor: 100,
      currencyExponent: 0,
      perEuroMicros: 100_000_000n,
    };
    expect(landedOf([euros(1, 9900), yen], [{ amountCents: 100, allocation: "value" }])).toEqual([
      99_000n,
      1_000n,
    ]);
  });

  it("des marchandises gratuites se partagent les frais aux pièces", () => {
    const free = [euros(1, 0), euros(3, 0)];
    expect(landedOf(free, [{ amountCents: 400, allocation: "value" }])).toEqual([
      100_000n,
      300_000n,
    ]);
  });

  it("une ligne gratuite parmi d'autres ne porte pas les frais à la valeur", () => {
    const mixed = [euros(5, 0), euros(5, 10)];
    expect(landedOf(mixed, [{ amountCents: 400, allocation: "value" }])).toEqual([0n, 400_000n]);
  });

  it("sans ligne reçue, les frais restent non répartis, et le disent", () => {
    expect(valueReceipt([], [{ amountCents: 1234, allocation: "value" }])).toEqual({
      lines: [],
      unallocatedMillicents: 1_234_000n,
    });
  });
});
