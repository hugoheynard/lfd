import type { PurchaseOrderLine } from "../../entities/purchase-order-line.js";
import { priceOrder } from "../purchase-order-pricing.js";

function line(
  id: string,
  position: number,
  pieces: readonly number[],
  price: number | null,
): PurchaseOrderLine {
  return {
    id,
    position,
    packId: null,
    packCount: null,
    unitPriceMinor: price,
    items: pieces.map((count, index) => ({
      id: `${id}-${index}`,
      sku: `SKU-${index}`,
      pieces: count,
    })),
  };
}

describe("priceOrder", () => {
  it("chiffre chaque ligne pièces × prix, dans l'ordre des rangs, et fait le total", () => {
    const pricing = priceOrder([line("b", 2, [3, 6, 6], 450), line("a", 1, [10], 1_299)]);
    expect(
      pricing.lines.map((priced) => [priced.lineId, priced.pieces, priced.totalMinor]),
    ).toEqual([
      ["a", 10, 12_990],
      ["b", 15, 6_750],
    ]);
    expect(pricing.totalMinor).toBe(19_740);
  });

  it("n'a pas de total tant qu'une ligne n'a pas de prix", () => {
    const pricing = priceOrder([line("a", 1, [10], 100), line("b", 2, [5], null)]);
    expect(pricing.lines[1]?.totalMinor).toBeNull();
    expect(pricing.totalMinor).toBeNull();
  });

  it("chiffre une commande vide à zéro", () => {
    expect(priceOrder([])).toEqual({ lines: [], totalMinor: 0 });
  });
});

describe("priceOrder, aux frontières", () => {
  // Le prix est PAR PIÈCE : des entiers, donc aucun arrondi à multiplier par la quantité.
  it("multiplie le prix d'une pièce par les pièces de tous les SKU de la ligne", () => {
    const priced = priceOrder([line("a", 1, [3, 4, 5], 7)]);
    expect(priced.lines[0]).toMatchObject({ pieces: 12, totalMinor: 84 });
    expect(Number.isInteger(priced.totalMinor)).toBe(true);
  });

  // Zéro est un prix (offert) ; null est l'absence : seul null supprime le total.
  it("garde un total quand une ligne est à zéro, et le perd quand une ligne n'a pas de prix", () => {
    expect(priceOrder([line("a", 1, [5], 0), line("b", 2, [5], 3)]).totalMinor).toBe(15);
    const partial = priceOrder([line("a", 1, [5], 3), line("b", 2, [5], null)]);
    expect(partial.totalMinor).toBeNull();
    expect(partial.lines.map((l) => l.totalMinor)).toEqual([15, null]);
  });

  it("range par rang même quand les lignes arrivent dans le désordre", () => {
    const priced = priceOrder([line("c", 3, [1], 1), line("a", 1, [1], 1), line("b", 2, [1], 1)]);
    expect(priced.lines.map((l) => l.lineId)).toEqual(["a", "b", "c"]);
  });

  it("ne modifie pas les lignes qu'on lui donne", () => {
    const lines = [line("b", 2, [1], 1), line("a", 1, [1], 1)];
    priceOrder(lines);
    expect(lines.map((l) => l.id)).toEqual(["b", "a"]);
  });

  // Le pire cas permis : 200 lignes de 100 000 pièces à 100 000 000 l'unité.
  it("reste un entier sûr au maximum de toutes les bornes", () => {
    const lines = Array.from({ length: 200 }, (_, index) =>
      line(`l${index}`, index + 1, [100_000], 100_000_000),
    );
    const { totalMinor } = priceOrder(lines);
    expect(totalMinor).toBe(2_000_000_000_000_000);
    expect(Number.isSafeInteger(totalMinor)).toBe(true);
  });
});
