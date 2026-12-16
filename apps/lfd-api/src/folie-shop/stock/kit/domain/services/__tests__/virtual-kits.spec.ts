import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import { BOX } from "../../entities/__tests__/kit-fixtures.js";
import { kitsAvailable, piecesFor } from "../virtual-kits.js";

describe("Le disponible d'un kit virtuel", () => {
  const available = (mug: number, tee: number) =>
    kitsAvailable(BOX, (sku) => (sku === "MUG" ? mug : tee));

  it("est le plus petit de ses composants, un kit entamé ne compte pas", () => {
    expect(available(10, 7)).toBe(3);
    expect(available(2, 100)).toBe(2);
    expect(available(10, 1)).toBe(0);
  });

  it("ne descend jamais sous zéro", () => {
    expect(available(-3, 10)).toBe(0);
  });

  it("demande ses pièces en nombre, et refuse ce qu'aucun mouvement ne porte", () => {
    expect(piecesFor(BOX, 4)).toEqual([
      { sku: "MUG", quantity: 4 },
      { sku: "TEE", quantity: 8 },
    ]);
    expect(() => piecesFor(BOX, 2_000_000_000)).toThrow(InvalidStockQuantityError);
  });
});
