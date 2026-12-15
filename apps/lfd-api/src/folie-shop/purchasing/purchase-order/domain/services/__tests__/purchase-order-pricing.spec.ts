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
