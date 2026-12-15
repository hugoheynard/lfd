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

describe("l'arrondi de la conversion, aux bornes", () => {
  it("la moitié exacte monte, un cheveu dessous descend, pour les exposants 0 et 3", () => {
    // 1 yen = 100 000 ÷ 200 000 = 0,5 millicentime ; à 200 001 yens l'euro, 0,49999…
    const yen = { pieces: 1, unitPriceMinor: 1, currencyExponent: 0 };
    expect(goodsInMillicents({ ...yen, perEuroMicros: 200_000_000_000n })).toBe(1n);
    expect(goodsInMillicents({ ...yen, perEuroMicros: 200_001_000_000n })).toBe(0n);
    // 0,001 dinar = 100 000 ÷ (1 000 × 200) = 0,5 millicentime.
    const dinar = { pieces: 1, unitPriceMinor: 1, currencyExponent: 3 };
    expect(goodsInMillicents({ ...dinar, perEuroMicros: 200_000_000n })).toBe(1n);
    expect(goodsInMillicents({ ...dinar, perEuroMicros: 200_000_001n })).toBe(0n);
  });

  /**
   * Le plus proche entier, jugé sans refaire la division : l'écart de la ligne
   * à sa valeur exacte ne dépasse jamais une demie unité, et la moitié monte.
   */
  it("rend toujours le millicentime le plus proche, pour tout exposant", () => {
    const rates = [1n, 163_520_000n, 1_083_200n, 7_812_345n, 999_999_999_999n];
    for (const currencyExponent of [0, 2, 3]) {
      for (const perEuroMicros of rates) {
        for (const [pieces, unitPriceMinor] of [
          [1, 1],
          [7, 333],
          [1000, 450],
          [123_457, 2_147_483],
        ] as const) {
          const goods = goodsInMillicents({
            pieces,
            unitPriceMinor,
            currencyExponent,
            perEuroMicros,
          });
          const exact = BigInt(pieces) * BigInt(unitPriceMinor) * 100_000n * 1_000_000n;
          const denominator = 10n ** BigInt(currencyExponent) * perEuroMicros;
          const gap = goods * denominator - exact;
          expect(2n * (gap < 0n ? -gap : gap)).toBeLessThanOrEqual(denominator);
          if (2n * (gap < 0n ? -gap : gap) === denominator) {
            expect(gap).toBeGreaterThan(0n);
          }
        }
      }
    }
  });

  it("reste exact au-delà de 2⁵³ : un million de pièces au plus gros prix entier", () => {
    const line = { ...euros(1_000_000, 2_147_483_647) };
    expect(goodsInMillicents(line)).toBe(1_000_000n * 2_147_483_647n * 1000n);
  });

  it("une ligne gratuite ou sans pièce vaut zéro, sans diviser par rien", () => {
    expect(goodsInMillicents(euros(0, 500))).toBe(0n);
    expect(goodsInMillicents(euros(9, 0))).toBe(0n);
  });
});

describe("la conservation des frais d'approche", () => {
  const costs: readonly ApproachCost[] = [
    { amountCents: 1, allocation: "value" },
    { amountCents: 100_001, allocation: "pieces" },
    { amountCents: 0, allocation: "value" },
    { amountCents: 7, allocation: "pieces" },
  ];
  const total = (1n + 100_001n + 7n) * 1000n;

  it("rien ne se perd ni ne se crée, quelle que soit la forme des lignes", () => {
    const shapes: readonly (readonly PricedPieces[])[] = [
      [euros(1, 1)],
      [euros(3, 100), euros(3, 100), euros(3, 100)],
      [euros(0, 500), euros(4, 500), euros(1, 0)],
      [euros(1, 0), euros(1, 0), euros(1, 0)],
      [euros(13, 7), euros(1, 999_999), euros(2, 1), euros(17, 333)],
    ];
    for (const lines of shapes) {
      const valued = valueReceipt(lines, costs);
      expect(valued.lines).toHaveLength(lines.length);
      expect(
        sum(valued.lines.map((line) => line.landedMillicents)) + valued.unallocatedMillicents,
      ).toBe(total);
      expect(valued.unallocatedMillicents).toBe(0n);
      expect(valued.lines.every((line) => line.landedMillicents >= 0n)).toBe(true);
    }
  });

  it("une seule ligne reçue porte tous les frais, quelle que soit la clé", () => {
    const only = [euros(5, 123)];
    expect(landedOf(only, [{ amountCents: 4321, allocation: "value" }])).toEqual([4_321_000n]);
    expect(landedOf(only, [{ amountCents: 4321, allocation: "pieces" }])).toEqual([4_321_000n]);
  });

  it("une ligne sans pièce ne porte rien, même aux pièces", () => {
    const lines = [euros(0, 500), euros(4, 500)];
    expect(landedOf(lines, [{ amountCents: 40, allocation: "pieces" }])).toEqual([0n, 40_000n]);
    expect(landedOf(lines, [{ amountCents: 40, allocation: "value" }])).toEqual([0n, 40_000n]);
  });

  it("aucune pièce reçue, des lignes présentes : tout reste non réparti", () => {
    const valued = valueReceipt([euros(0, 500), euros(0, 900)], costs);
    expect(valued.lines.map((line) => line.landedMillicents)).toEqual([0n, 0n]);
    expect(valued.unallocatedMillicents).toBe(total);
  });

  it("le reste d'un millicentime va à la première ligne à égalité, jamais à la dernière", () => {
    // 1 centime = 1 000 millicentimes sur trois lignes égales : 334, 333, 333.
    const equal = [euros(2, 100), euros(2, 100), euros(2, 100)];
    expect(landedOf(equal, [{ amountCents: 1, allocation: "value" }])).toEqual([334n, 333n, 333n]);
    expect(landedOf(equal, [{ amountCents: 1, allocation: "pieces" }])).toEqual([334n, 333n, 333n]);
  });

  it("un frais nul ne change rien, et sans frais aucune ligne ne porte rien", () => {
    expect(landedOf([euros(2, 100)], [{ amountCents: 0, allocation: "value" }])).toEqual([0n]);
    expect(valueReceipt([euros(2, 100)], [])).toEqual({
      lines: [{ goodsMillicents: 200_000n, landedMillicents: 0n }],
      unallocatedMillicents: 0n,
    });
  });

  it("la valeur des marchandises ne dépend pas des frais", () => {
    const lines = [euros(3, 1234), { ...euros(5, 99), perEuroMicros: 1_083_200n }];
    const bare = valueReceipt(lines, []).lines.map((line) => line.goodsMillicents);
    const charged = valueReceipt(lines, costs).lines.map((line) => line.goodsMillicents);
    expect(charged).toEqual(bare);
  });
});
