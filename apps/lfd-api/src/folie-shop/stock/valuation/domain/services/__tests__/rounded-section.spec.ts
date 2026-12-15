import { exactTotal, roundedSection, toCents } from "../rounded-section.js";

describe("toCents", () => {
  it.each([
    [499n, 0],
    [500n, 1],
    [1_499n, 1],
    [-499n, 0],
    [-500n, -1],
    [-1_500n, -2],
  ])("%s millicentimes font %d centimes", (millicents, cents) => {
    expect(toCents(millicents)).toBe(cents);
  });
});

describe("roundedSection", () => {
  const line = (valueMillicents: bigint) => ({
    nature: "Vente",
    sku: "TEE",
    pieces: 1,
    valueMillicents,
  });

  it("trois tiers d'un centime : la ligne d'arrondi porte ce que les détails ont perdu", () => {
    const lines = roundedSection(
      [line(400n), line(400n), line(400n)],
      exactTotal("Total", { pieces: 3, valueMillicents: 1_200n }),
    );
    expect(lines.map(({ kind, cents }) => [kind, cents])).toEqual([
      ["detail", 0],
      ["detail", 0],
      ["detail", 0],
      ["rounding", 1],
      ["total", 1],
    ]);
  });

  it("l'arrondi peut être négatif, et s'écrit même nul", () => {
    const total = (valueMillicents: bigint) => exactTotal("Total", { pieces: 0, valueMillicents });
    const rounding = roundedSection([line(600n), line(600n)], total(1_200n)).at(-2);
    expect(rounding).toMatchObject({ kind: "rounding", cents: -1 });
    expect(roundedSection([], total(0n)).map(({ cents }) => cents)).toEqual([0, 0]);
  });
});
