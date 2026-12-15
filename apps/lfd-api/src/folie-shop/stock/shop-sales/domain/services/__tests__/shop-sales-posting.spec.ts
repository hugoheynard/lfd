import { ShelfBook, type Shelf } from "../../../../shelf/domain/shelf-book.js";
import { salePosting } from "../shop-sales-posting.js";

const shelf = (binCode: string, onHand: number, picked = 0): Shelf => ({
  ...{ binId: binCode, binCode, founding: binCode === "GENERAL", sku: "TEE", corrections: 0 },
  holdings: [{ locationId: "s", onHand, picked }],
});

const exits = (posted: number, ...shelves: Shelf[]) =>
  salePosting(
    "s",
    [{ sku: "TEE", quantity: posted, posted, missing: 0 }],
    new ShelfBook(shelves),
  ).map((line) => [line.place.binId, line.quantity]);

describe("salePosting — d'où sortent les pièces vendues", () => {
  it("GENERAL d'abord, puis les adresses par code", () => {
    expect(exits(6, shelf("B-1", 2), shelf("A-1", 2), shelf("GENERAL", 3))).toEqual([
      ["GENERAL", 3],
      ["A-1", 2],
      ["B-1", 1],
    ]);
  });

  it("les pièces d'un carton en dernier, et une seule sortie par adresse", () => {
    expect(exits(3, shelf("GENERAL", 3, 2), shelf("A-1", 2))).toEqual([
      ["GENERAL", 1],
      ["A-1", 2],
    ]);
    expect(exits(4, shelf("GENERAL", 3, 2), shelf("A-1", 2))).toEqual([
      ["GENERAL", 2],
      ["A-1", 2],
    ]);
  });

  it("rien à sortir, rien d'écrit", () => {
    expect(exits(0, shelf("GENERAL", 3))).toEqual([]);
  });
});
