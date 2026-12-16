import { measured, stockPieces, type SoldLine } from "../sold-pieces.js";

const sold = (
  sku: string,
  quantity: number,
  perKit: Readonly<Record<string, number>> = {},
): SoldLine => ({
  ...{ sku, quantity, posted: quantity, missing: 0 },
  components: Object.entries(perKit).map(([component, each]) => ({
    ...{ sku: component, quantity: each * quantity, posted: each * quantity, missing: 0 },
  })),
});
const held = (stock: Readonly<Record<string, number>>) => (sku: string) => stock[sku] ?? 0;

describe("Les pièces d'un lot de ventes", () => {
  const box = (quantity: number) => sold("BOX", quantity, { MUG: 1, TEE: 2 });

  it("un kit sort ses composants, et reste lisible comme le kit", () => {
    const lines = measured([box(2)], held({ MUG: 5, TEE: 5 }));
    expect(lines).toMatchObject([{ sku: "BOX", quantity: 2, posted: 2, missing: 0 }]);
    expect(stockPieces(lines)).toEqual([
      { sku: "MUG", quantity: 2, posted: 2, missing: 0 },
      { sku: "TEE", quantity: 4, posted: 4, missing: 0 },
    ]);
  });

  it("un composant manque : l'autre sort quand même, l'écart est sur celui qui manque", () => {
    const [line] = measured([box(2)], held({ MUG: 2, TEE: 3 }));
    expect(line).toMatchObject({
      ...{ posted: 1, missing: 1 },
      components: [
        { sku: "MUG", posted: 2, missing: 0 },
        { sku: "TEE", posted: 3, missing: 1 },
      ],
    });
  });

  it("le même article vendu seul et dans un kit ne sort pas deux fois la même pièce", () => {
    const lines = measured([box(1), sold("TEE", 2)], held({ MUG: 1, TEE: 3 }));
    expect(stockPieces(lines)).toEqual([
      { sku: "MUG", quantity: 1, posted: 1, missing: 0 },
      { sku: "TEE", quantity: 4, posted: 3, missing: 1 },
    ]);
    expect(lines.map(({ sku, missing }) => [sku, missing])).toEqual([
      ["BOX", 1],
      ["TEE", 0],
    ]);
  });

  it("un solde négatif vaut zéro", () => {
    expect(measured([sold("TEE", 1)], held({ TEE: -2 }))).toMatchObject([
      { posted: 0, missing: 1 },
    ]);
  });
});
