import { ShelfBook, type Shelf } from "../shelf-book.js";

const shelf = (over: Partial<Shelf> = {}): Shelf => ({
  binId: "w-gen",
  binCode: "GENERAL",
  founding: true,
  sku: "TEE",
  corrections: 2,
  holdings: [
    { locationId: "w", onHand: 5, picked: 3 },
    { locationId: "o", onHand: 4, picked: 0 },
  ],
  ...over,
});

describe("ShelfBook — ce qu'on trouverait sur l'étagère", () => {
  const book = new ShelfBook([
    shelf(),
    shelf({
      binId: "w-a1",
      binCode: "A-1",
      founding: false,
      corrections: 0,
      holdings: [{ locationId: "w", onHand: 1, picked: 4 }],
    }),
  ]);

  it("additionne l'entrepôt et l'en-ligne, sans ce qui est dans un carton", () => {
    expect(book.balanceAt("w-gen", "TEE")).toBe(6);
    expect(book.correctionsAt("w-gen", "TEE")).toBe(2);
  });

  it("garde un solde négatif : on a prélevé plus que le système n'y croyait", () => {
    expect(book.balanceAt("w-a1", "TEE")).toBe(-3);
    expect(book.freeAt("w-a1", "TEE", "w")).toBe(0);
  });

  it("vaut zéro là où il ne sait rien", () => {
    expect(book.balanceAt("w-gen", "CAP")).toBe(0);
    expect(book.correctionsAt("ailleurs", "TEE")).toBe(0);
    expect(book.freeAt("w-gen", "TEE", "s")).toBe(0);
  });

  it("donne à chacun ses pièces", () => {
    expect(book.freeAt("w-gen", "TEE", "w")).toBe(2);
    expect(book.onHandOf("TEE", "w")).toBe(6);
    expect(book.onHandOf("TEE", "o")).toBe(4);
    expect(book.keysOf(new Set(["CAP"]))).toEqual([]);
    expect(book.keysOf(new Set(["TEE"]))).toHaveLength(3);
  });
});
