import { InvalidItemRefError } from "../errors/ledger-errors.js";
import { itemRef, NO_LOT } from "../stock-item-ref.js";

describe("itemRef", () => {
  it("garde la clé telle quelle", () => {
    expect(itemRef("TSH-001-M-NOIR")).toBe("TSH-001-M-NOIR");
  });

  it.each(["", " ", "TSH 001", "TSH-001\n"])("refuse « %s »", (value) => {
    expect(() => itemRef(value)).toThrow(InvalidItemRefError);
  });

  it("le lot d'un article non suivi par lot est NONE, une valeur écrite", () => {
    expect(NO_LOT).toBe("NONE");
  });
});
