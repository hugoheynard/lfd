import { QuantityOffMultipleError } from "../../../../domain/errors/sale-quantity-errors.js";
import { ensureKeptMultiples, type KeptQuantityChange } from "../revised-lines.js";

/**
 * Le multiple d'une ligne gardée dont la quantité change
 * (`documentation/catalogue/plan-multiple-de-commande.md`, Q7) : tenue au
 * multiple publié aujourd'hui, comme au minimum.
 */

function change(quantity: number, saleUnit: "piece" | "weight" = "piece"): KeptQuantityChange {
  return { sku: "BRD-LOB-1", productName: "Pain lobster", saleUnit, quantity };
}

const BY_TWELVE = new Map([["BRD-LOB-1", 12]]);

describe("ensureKeptMultiples", () => {
  it("laisse passer une ligne gardée changée sur le multiple", () => {
    expect(() => ensureKeptMultiples([change(24)], BY_TWELVE)).not.toThrow();
  });

  it("refuse une ligne gardée changée hors du multiple", () => {
    expect(() => ensureKeptMultiples([change(15)], BY_TWELVE)).toThrow(QuantityOffMultipleError);
  });

  it("laisse passer un article sorti du catalogue : aucun multiple connu", () => {
    expect(() => ensureKeptMultiples([change(15)], new Map())).not.toThrow();
  });

  it("laisse passer un article sans multiple, ou au poids", () => {
    expect(() => ensureKeptMultiples([change(15)], new Map([["BRD-LOB-1", null]]))).not.toThrow();
    expect(() => ensureKeptMultiples([change(250, "weight")], BY_TWELVE)).not.toThrow();
  });
});
