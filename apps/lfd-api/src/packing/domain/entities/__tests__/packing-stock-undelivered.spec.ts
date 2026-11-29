import {
  PackedStockInconsistentError,
  StockMoveQuantityInvalidError,
} from "../../errors/packing-shop-release-errors.js";
import { PackingStock } from "../packing-stock.js";

/**
 * **Les pièces au bac d'une commande qui ne partira jamais** sont mises de
 * côté (`plan-pointage-avant-facture.md`, § 30 S2) : du bac au manquant,
 * jamais par le libre.
 */

function stock(counters: { readonly received: number; readonly packed: number }): PackingStock {
  return PackingStock.fromSnapshot({
    serviceDay: "2030-03-12",
    sku: "CRO",
    received: counters.received,
    returned: 0,
    packed: counters.packed,
    sentToShop: 0,
    reservations: [],
    missing: 0,
  });
}

describe("PackingStock.setAsidePacked", () => {
  it("du bac au manquant : le libre ne bouge pas, rien n'est rendu", () => {
    const held = stock({ received: 10, packed: 4 });
    const freeBefore = held.free;

    held.setAsidePacked(3, "piece");

    expect(held.packed).toBe(1);
    expect(held.missing).toBe(3);
    expect(held.free).toBe(freeBefore);
    expect(held.returned).toBe(0);
    expect(held.toSnapshot()).toMatchObject({ packed: 1, missing: 3, received: 10 });
  });

  it("refuse plus que la réserve ne compte au bac", () => {
    expect(() => stock({ received: 10, packed: 2 }).setAsidePacked(3, "piece")).toThrow(
      PackedStockInconsistentError,
    );
  });

  it.each([-1, 1.5])("refuse une quantité invalide (%p)", (quantity) => {
    expect(() => stock({ received: 10, packed: 4 }).setAsidePacked(quantity, "piece")).toThrow(
      StockMoveQuantityInvalidError,
    );
  });
});
