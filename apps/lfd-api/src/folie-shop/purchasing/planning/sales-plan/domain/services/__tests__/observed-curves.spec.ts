import { observedCurves } from "../observed-curves.js";

const variant = (sku: string, productId: string, sizeCode: string | null, categoryId = "tees") => ({
  ...{ sku, productId, sizeCode, categoryId },
});
const VARIANTS = [
  variant("A-S", "a", "S"),
  variant("A-M", "a", "M"),
  variant("B-M", "b", "M"),
  variant("MUG", "c", null, "mugs"),
];
// Un mercredi au dimanche de fin : des jours comparés entre eux seulement.
const SEASON = {
  salesFrom: "2001-02-07",
  salesTo: "2001-03-04",
  products: [{ productId: "a" }, { productId: "c" }],
};
const sold = (sku: string, monday: string, pieces: number) => ({ sku, monday, pieces });

describe("La courbe observée sur les saisons passées", () => {
  it("rien de vendu, pas de courbe", () => {
    expect(observedCurves([SEASON], VARIANTS, []).size).toBe(0);
    expect(observedCurves([], VARIANTS, [sold("A-S", "2001-02-12", 5)]).size).toBe(0);
  });

  it("compte les semaines qui touchent la saison, la première et la dernière comprises", () => {
    const curves = observedCurves([SEASON], VARIANTS, [
      sold("A-S", "2001-01-29", 100),
      sold("A-S", "2001-02-05", 1),
      sold("A-M", "2001-02-26", 3),
      sold("A-M", "2001-03-05", 100),
    ]);
    expect(curves.get("tees")).toEqual({
      weights: [
        { sizeCode: "S", weight: 1 },
        { sizeCode: "M", weight: 3 },
      ],
      pieces: 4,
    });
  });

  it("ignore un produit hors de l'assortiment, un article inconnu et un produit sans taille", () => {
    const curves = observedCurves([SEASON], VARIANTS, [
      sold("B-M", "2001-02-12", 5),
      sold("???", "2001-02-12", 5),
      sold("MUG", "2001-02-12", 5),
    ]);
    expect(curves.size).toBe(0);
  });
});
