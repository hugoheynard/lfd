import { creditGaps, type ShippedLine } from "../credit-gap.js";

const line = (sku: string, valueMillicents: bigint, pieces = 1): ShippedLine => ({
  sku,
  pieces,
  valueMillicents,
});
const amounts = (lines: readonly ShippedLine[], credit: bigint) =>
  creditGaps(lines, credit).map((gap) => gap.amountMillicents);

describe("creditGaps — ce que l'avoir ne rend pas", () => {
  const lines = [line("SKU-A", 100n), line("SKU-B", 100n), line("SKU-C", 100n)];

  it("se répartit à la valeur sortie, au plus fort reste, sans rien perdre", () => {
    expect(amounts(lines, 200n)).toEqual([34n, 33n, 33n]);
    expect(amounts([line("SKU-A", 900n), line("SKU-B", 100n)], 500n)).toEqual([450n, 50n]);
  });

  it("un avoir plus fort que la valeur donne l'écart opposé, au même arrondi", () => {
    expect(amounts(lines, 400n)).toEqual([-34n, -33n, -33n]);
  });

  it("un avoir juste n'écrit rien ; un refus laisse toute la valeur", () => {
    expect(amounts(lines, 300n)).toEqual([]);
    expect(amounts(lines, 0n)).toEqual([100n, 100n, 100n]);
  });

  it("des pièces sorties sans valeur se répartissent au nombre de pièces", () => {
    expect(amounts([line("SKU-A", 0n, 3), line("SKU-B", 0n, 1)], 400n)).toEqual([-300n, -100n]);
    expect(amounts([line("SKU-A", 0n, 3)], 0n)).toEqual([]);
  });

  it("une ligne sans valeur ne porte rien à côté d'une qui en a", () => {
    expect(creditGaps([line("SKU-A", 0n), line("SKU-B", 10n)], 0n)).toEqual([
      { sku: "SKU-B", amountMillicents: 10n },
    ]);
  });
});
