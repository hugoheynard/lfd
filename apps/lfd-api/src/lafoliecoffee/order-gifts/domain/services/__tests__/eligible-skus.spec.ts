import { eligibleSkusOf } from "../eligible-skus.js";

const PRODUCTS = new Map([
  ["GAL-1", "galette"],
  ["CID-VENDU", "cidre"],
]);

describe("eligibleSkusOf", () => {
  it("écarte les déclinaisons du produit offert, garde les autres et les inconnues", () => {
    expect(eligibleSkusOf(["GAL-1", "CID-VENDU", "INCONNU"], "cidre", PRODUCTS)).toEqual([
      "GAL-1",
      "INCONNU",
    ]);
  });

  it("garde tout quand le produit offert n'est pas connu", () => {
    expect(eligibleSkusOf(["GAL-1", "CID-VENDU"], null, PRODUCTS)).toHaveLength(2);
  });
});
