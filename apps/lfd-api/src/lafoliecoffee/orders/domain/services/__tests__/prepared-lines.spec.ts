import { PreparedUnitMismatchError } from "../../errors/order-gift-errors.js";
import { preparedLinesOf, preparedOfMarkedLines } from "../prepared-lines.js";

interface Line {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: string;
  readonly options: readonly string[];
}

/** Le préparé (`plan-une-seule-bouteille.md`, U3) : ce que le client paie, plus son cadeau. */

const PAID: readonly Line[] = [
  { sku: "GAL", quantity: 3, saleUnit: "piece", options: [] },
  { sku: "CID", quantity: 2, saleUnit: "piece", options: ["frais"] },
];
const GIFT: Line = { sku: "CID", quantity: 3, saleUnit: "piece", options: [] };

describe("preparedLinesOf", () => {
  it("🔴 2 payés et 3 offerts : une ligne de 5, à sa place, avec les options de la payée", () => {
    expect(preparedLinesOf(PAID, GIFT)).toEqual([
      PAID[0],
      { sku: "CID", quantity: 5, saleUnit: "piece", options: ["frais"] },
    ]);
  });

  it("un article seulement offert ferme la liste", () => {
    const gift = { ...GIFT, sku: "JUS" };
    expect(preparedLinesOf(PAID, gift)).toEqual([...PAID, gift]);
    expect(preparedLinesOf<Line>([], gift)).toEqual([gift]);
  });

  it("sans cadeau à part, rend les lignes telles quelles", () => {
    expect(preparedLinesOf(PAID, null)).toBe(PAID);
  });

  it("refuse d'additionner des grammes et des pièces", () => {
    const byWeight = [{ ...GIFT, saleUnit: "weight", quantity: 1_200 }];
    expect(() => preparedLinesOf(byWeight, GIFT)).toThrow(PreparedUnitMismatchError);
  });
});

describe("preparedOfMarkedLines — les vues", () => {
  it("fond la ligne marquée dans la payée du même article", () => {
    const lines = [
      { sku: "CID", quantity: 2 },
      { sku: "GAL", quantity: 3 },
      { sku: "CID", quantity: 3, gift: true },
    ];
    expect(preparedOfMarkedLines(lines)).toEqual([
      { sku: "CID", quantity: 5 },
      { sku: "GAL", quantity: 3 },
    ]);
  });

  it("une commande d'avant, son article seulement offert : rien ne bouge", () => {
    const lines = [
      { sku: "CID", quantity: 3, gift: true },
      { sku: "GAL", quantity: 3 },
    ];
    expect(preparedOfMarkedLines(lines)).toBe(lines);
  });
});
